import { initializeApp, cert, applicationDefault, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { config } from './env.js';

let adminAuthInstance = null;
let serviceAccountActive = false;
let testVerifierOverride = null;

// Process-local revocation watermark fallback (complementing Firebase Admin revokeRefreshTokens)
const localRevokedAtSec = new Map();

function parseServiceAccountFromEnv() {
  const rawJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawJson) {
    try {
      const jsonText = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf8');
      const parsed = JSON.parse(jsonText);
      if (parsed && parsed.client_email && parsed.private_key) {
        return {
          ...parsed,
          project_id: parsed.project_id || config.firebaseProjectId,
        };
      }
    } catch {
      console.error('[Firebase Admin] Invalid FIREBASE_SERVICE_ACCOUNT_JSON configuration.');
    }
  }

  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKeyRaw = (process.env.FIREBASE_PRIVATE_KEY || '').trim();
  if (clientEmail && privateKeyRaw && config.firebaseProjectId) {
    return {
      projectId: config.firebaseProjectId,
      clientEmail,
      privateKey: privateKeyRaw.replace(/\\n/g, '\n'),
    };
  }

  return null;
}

export function initFirebaseAdmin() {
  if (adminAuthInstance) {
    return adminAuthInstance;
  }

  let app;
  if (getApps().length > 0) {
    app = getApp();
  } else {
    const serviceAccount = parseServiceAccountFromEnv();
    if (serviceAccount) {
      app = initializeApp({
        credential: cert(serviceAccount),
        projectId: serviceAccount.project_id || serviceAccount.projectId || config.firebaseProjectId,
      });
      serviceAccountActive = true;
    } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      app = initializeApp({
        credential: applicationDefault(),
        ...(config.firebaseProjectId ? { projectId: config.firebaseProjectId } : {}),
      });
      serviceAccountActive = true;
    } else if (config.firebaseProjectId) {
      app = initializeApp({
        projectId: config.firebaseProjectId,
      });
      serviceAccountActive = false;
    } else {
      throw new Error('Firebase Admin cannot initialize: FIREBASE_PROJECT_ID is not configured.');
    }
  }

  adminAuthInstance = getAuth(app);
  return adminAuthInstance;
}

export function hasServiceAccountCredentials() {
  if (!adminAuthInstance && config.firebaseProjectId) {
    initFirebaseAdmin();
  }
  return serviceAccountActive;
}

export function getFirebaseAdminAuth() {
  return initFirebaseAdmin();
}

/**
 * Allows automated tests to inject an offline Firebase ID Token verifier
 * when running in sandboxed/offline CI without Google network access.
 */
export function setFirebaseVerifierForTests(verifierFn) {
  if (!config.isTest) {
    throw new Error('Test verifier override is permitted only in test environment.');
  }
  testVerifierOverride = verifierFn;
  localRevokedAtSec.clear();
}

export function clearLocalRevocationsForTests() {
  if (config.isTest) {
    localRevokedAtSec.clear();
  }
}

function mapFirebaseAuthError(err) {
  if (err && (err.status === 401 || err.status === 403 || err.status === 500)) {
    return err;
  }

  const code = err?.code || err?.errorInfo?.code || '';
  if (code === 'auth/id-token-expired') {
    const mapped = new Error('Session expired. Please sign in again.');
    mapped.status = 401;
    mapped.code = 'TOKEN_EXPIRED';
    return mapped;
  }
  if (code === 'auth/id-token-revoked') {
    const mapped = new Error('Session has been revoked. Please sign in again.');
    mapped.status = 401;
    mapped.code = 'TOKEN_REVOKED';
    return mapped;
  }
  if (code === 'auth/user-disabled') {
    const mapped = new Error('This account has been disabled.');
    mapped.status = 403;
    mapped.code = 'USER_DISABLED';
    return mapped;
  }

  const mapped = new Error('Invalid or unauthorized Firebase authentication token.');
  mapped.status = 401;
  mapped.code = 'INVALID_TOKEN';
  return mapped;
}

/**
 * Cryptographically verifies a Firebase Authentication ID Token using the Firebase Admin SDK.
 * Rejects malformed, unsigned, expired, revoked, disabled, and anonymous tokens.
 */
export async function verifyFirebaseIdToken(idToken) {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 8192) {
    const err = new Error('Invalid authentication token.');
    err.status = 401;
    err.code = 'INVALID_TOKEN';
    throw err;
  }

  if (!config.firebaseProjectId && !testVerifierOverride) {
    const err = new Error('Server authentication is not configured (FIREBASE_PROJECT_ID missing).');
    err.status = 500;
    err.code = 'AUTH_NOT_CONFIGURED';
    throw err;
  }

  let decoded;
  try {
    if (testVerifierOverride) {
      decoded = await testVerifierOverride(idToken);
    } else {
      const auth = getFirebaseAdminAuth();
      const checkRevoked = serviceAccountActive && config.checkFirebaseRevoked;
      decoded = await auth.verifyIdToken(idToken, checkRevoked);
    }
  } catch (err) {
    throw mapFirebaseAuthError(err);
  }

  const uid = typeof decoded?.uid === 'string' && decoded.uid.trim()
    ? decoded.uid.trim()
    : typeof decoded?.sub === 'string' && decoded.sub.trim()
    ? decoded.sub.trim()
    : '';

  if (!uid || uid.length > 128) {
    const err = new Error('Invalid Firebase user identifier in token.');
    err.status = 401;
    err.code = 'INVALID_TOKEN';
    throw err;
  }

  const revokedAt = localRevokedAtSec.get(uid);
  const issuedAt = typeof decoded.iat === 'number' ? decoded.iat : 0;
  if (revokedAt && issuedAt && issuedAt < revokedAt) {
    const err = new Error('Session has been signed out or revoked. Please sign in again.');
    err.status = 401;
    err.code = 'TOKEN_REVOKED';
    throw err;
  }

  const signInProvider = decoded.firebase?.sign_in_provider || '';
  if (signInProvider === 'anonymous') {
    const err = new Error('Anonymous sessions are not authorized for this resource.');
    err.status = 403;
    err.code = 'ANONYMOUS_FORBIDDEN';
    throw err;
  }

  return {
    uid,
    email: typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '',
    emailVerified: Boolean(decoded.email_verified),
    name: typeof decoded.name === 'string' ? decoded.name.trim() : '',
    picture: typeof decoded.picture === 'string' ? decoded.picture.trim() : '',
    signInProvider,
    authTime: typeof decoded.auth_time === 'number' ? decoded.auth_time : null,
    claims: decoded,
  };
}

/**
 * Revokes a user's Firebase refresh tokens on logout and sets a local revocation watermark.
 */
export async function revokeFirebaseUserTokens(uid) {
  if (!uid) return;
  localRevokedAtSec.set(uid, Math.floor(Date.now() / 1000) + 1);

  if (!config.firebaseProjectId && !testVerifierOverride) return;
  try {
    const auth = getFirebaseAdminAuth();
    if (serviceAccountActive) {
      await auth.revokeRefreshTokens(uid);
    }
  } catch (err) {
    // Log sanitized failure without breaking logout cleanup
    console.warn('[Firebase Admin] Refresh token revocation warning:', err?.code || 'unknown');
  }
}

/**
 * Syncs RBAC role into Firebase Custom Claims when Admin credentials are active.
 */
export async function syncFirebaseUserRoleClaim(uid, role) {
  if (!uid || !serviceAccountActive) return;
  try {
    const auth = getFirebaseAdminAuth();
    const userRecord = await auth.getUser(uid);
    const currentClaims = userRecord.customClaims || {};
    await auth.setCustomUserClaims(uid, {
      ...currentClaims,
      role,
      admin: role === 'admin',
      eventCoordinator: role === 'event_coordinator' || role === 'admin',
    });
  } catch (err) {
    console.warn('[Firebase Admin] Custom claims sync skipped:', err?.code || 'unavailable');
  }
}
