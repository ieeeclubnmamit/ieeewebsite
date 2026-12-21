import { initializeApp } from 'firebase/app';
import {
  getAuth,
  browserLocalPersistence,
  setPersistence,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';
import { parseNmamitIdentity } from './nmamitId.js';

// ─── Firebase Configuration (via Vite Environment Variables) ─────────
// Static `import.meta.env.VITE_*` accesses are required for Vite production build substitution,
// guarded by `typeof import.meta.env === 'object'` so plain Node tests can also import this module.
const hasViteEnv = typeof import.meta.env === 'object' && import.meta.env !== null;
const rawApiBaseUrl = String((hasViteEnv ? import.meta.env.VITE_API_BASE_URL : '') || '')
  .trim()
  .replace(/\/+$/, '');

/**
 * Resolves relative `/api/...` paths against `VITE_API_BASE_URL` when deployed
 * to a dedicated static frontend host (e.g. Vercel -> Render API backend).
 */
export function resolveApiUrl(pathOrUrl) {
  if (!pathOrUrl || typeof pathOrUrl !== 'string') return pathOrUrl;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const normalizedPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return rawApiBaseUrl ? `${rawApiBaseUrl}${normalizedPath}` : normalizedPath;
}

const firebaseConfig = {
  apiKey: (hasViteEnv ? import.meta.env.VITE_FIREBASE_API_KEY : '') || '',
  authDomain: (hasViteEnv ? import.meta.env.VITE_FIREBASE_AUTH_DOMAIN : '') || '',
  projectId: (hasViteEnv ? import.meta.env.VITE_FIREBASE_PROJECT_ID : '') || '',
  storageBucket: (hasViteEnv ? import.meta.env.VITE_FIREBASE_STORAGE_BUCKET : '') || '',
  messagingSenderId: (hasViteEnv ? import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID : '') || '',
  appId: (hasViteEnv ? import.meta.env.VITE_FIREBASE_APP_ID : '') || '',
  measurementId: (hasViteEnv ? import.meta.env.VITE_FIREBASE_MEASUREMENT_ID : '') || '',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId
);

let app = null;
let auth = null;
let db = null;
let storage = null;
let firestoreModPromise = null;
let storageModPromise = null;
let persistencePromise = Promise.resolve();

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);

  // Persist Firebase auth across page refreshes and navigation until explicit logout
  persistencePromise = setPersistence(auth, browserLocalPersistence).catch(() => {});
} else {
  console.warn('[Firebase] VITE_FIREBASE_* environment variables are not configured.');
}

async function requireFirebaseAuth() {
  if (!auth) {
    throw new Error('Authentication is not configured. Please set VITE_FIREBASE_* environment variables.');
  }
  await persistencePromise;
  return auth;
}

async function requireFirestore() {
  if (!app) {
    throw new Error('Database service is not configured.');
  }
  if (!firestoreModPromise) {
    firestoreModPromise = import('firebase/firestore');
  }
  const mod = await firestoreModPromise;
  if (!db) {
    db = mod.getFirestore(app);
  }
  return { fbDb: db, ...mod };
}

async function requireStorage() {
  if (!app) {
    throw new Error('Storage service is not configured.');
  }
  if (!storageModPromise) {
    storageModPromise = import('firebase/storage');
  }
  const mod = await storageModPromise;
  if (!storage) {
    storage = mod.getStorage(app);
  }
  return { fbStorage: storage, ...mod };
}

function clearClientAuthStorage() {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem('ieee_qr_user');
    localStorage.removeItem('ieee_member_profile');
    localStorage.removeItem('ieee_registered_events');
  } catch {
    // ignore storage errors
  }
}

// ─── Auth Helpers ─────────────────────────────────────────────────

/** Register a new user with email + password, set displayName, and dispatch verification email */
export async function registerWithEmail(email, password, displayName = '') {
  const fbAuth = await requireFirebaseAuth();
  const cred = await createUserWithEmailAndPassword(fbAuth, email, password);
  if (displayName && typeof displayName === 'string' && displayName.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim() }).catch(() => {});
  }
  await sendEmailVerification(cred.user);
  return cred.user;
}

/** Sign in an existing user with email + password */
export async function loginWithEmail(email, password) {
  const fbAuth = await requireFirebaseAuth();
  const cred = await signInWithEmailAndPassword(fbAuth, email, password);
  return cred.user;
}

/** Resend email verification to the currently signed-in user */
export async function resendVerificationEmail(user) {
  const target = user || auth?.currentUser;
  if (!target) throw new Error('No signed-in user to verify.');
  await sendEmailVerification(target);
}

export const ALLOWED_GOOGLE_DOMAIN = 'nmamit.in';

const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
]);

/** Maps Firebase Auth error codes to actionable user-facing messages. */
export function friendlyFirebaseAuthError(code, fallbackMessage = '') {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please verify your credentials.';
    case 'auth/email-already-in-use':
      return 'An account with this college email already exists. Try signing in.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in was closed before completion.';
    case 'auth/popup-blocked':
      return 'Google sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
    case 'auth/cancelled-popup-request':
      return 'Sign-in popup was cancelled because another sign-in window was opened. Please try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Google Sign-In in Firebase Authentication settings.';
    case 'auth/operation-not-allowed':
      return 'Google Sign-In is not enabled in Firebase Authentication settings.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using password sign-in. Sign in with your email and password instead.';
    case 'auth/network-request-failed':
      return 'Network error while contacting Google Sign-In. Please check your connection and try again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact an administrator for assistance.';
    case 'auth/internal-error':
      return 'Google Sign-In encountered a configuration or network error. Please try again.';
    default:
      return fallbackMessage || 'Authentication failed. Please check your network and try again.';
  }
}

function buildGoogleAuthProvider() {
  const provider = new GoogleAuthProvider();
  // Hint Google Workspace domain while always showing account picker so users can switch to @nmamit.in
  provider.setCustomParameters({
    hd: ALLOWED_GOOGLE_DOMAIN,
    prompt: 'select_account',
  });
  return provider;
}

/**
 * Sign in with Google popup (invoked synchronously on click to preserve user activation),
 * falling back to redirect sign-in if the browser blocks popups.
 * Returns the signed-in Firebase user, or `null` when a redirect navigation was started.
 */
export async function loginWithGoogle() {
  if (!auth) {
    throw new Error('Authentication is not configured. Please set VITE_FIREBASE_* environment variables.');
  }
  const provider = buildGoogleAuthProvider();
  try {
    const cred = await signInWithPopup(auth, provider);
    return cred.user;
  } catch (err) {
    if (POPUP_FALLBACK_CODES.has(err?.code)) {
      await persistencePromise;
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw err;
  }
}

/** Completes an in-progress Google redirect sign-in if one occurred. */
export async function consumeGoogleRedirectResult() {
  if (!auth) return null;
  await persistencePromise;
  const result = await getRedirectResult(auth);
  return result?.user || null;
}

/**
 * Validates domain/privileges for a Google-authenticated Firebase user and
 * performs a best-effort Firestore profile initialization without failing login if Firestore is offline.
 */
export async function finalizeGoogleSignIn(user) {
  if (!user) return null;

  if (!user.emailVerified) {
    await logoutUser().catch(() => {});
    throw new Error('Please verify your email address with Google before signing in.');
  }

  const userEmail = (user.email || '').trim().toLowerCase();
  if (!userEmail.endsWith(`@${ALLOWED_GOOGLE_DOMAIN}`)) {
    let isBackendPrivileged = false;
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(resolveApiUrl('/api/auth/session'), {
        method: 'POST',
        headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
      });
      const data = await res.json().catch(() => null);
      isBackendPrivileged = Boolean(
        res.ok &&
          data?.success &&
          (data.user?.role === 'admin' || data.user?.role === 'event_coordinator')
      );
    } catch {
      isBackendPrivileged = false;
    }
    if (!isBackendPrivileged) {
      await logoutUser().catch(() => {});
      throw new Error(`Please use your NMAMIT college email (@${ALLOWED_GOOGLE_DOMAIN}) to sign in.`);
    }
  }

  try {
    const existing = await getUserProfile(user.uid);
    if (!existing) {
      const parsed = parseNmamitIdentity(user.displayName || '');
      await createUserProfile(user.uid, {
        name: parsed?.name || user.displayName || 'Member',
        email: userEmail,
        collegeEmail: userEmail,
        branch: parsed?.branchName || parsed?.branchCode || '',
        year: parsed?.yearLabel || '',
        usn: parsed?.usn || '',
        role: 'student',
        photoURL: user.photoURL || '',
        bio: '',
        skills: [],
        socials: {
          linkedin: '',
          github: '',
          instagram: '',
          website: '',
        },
        achievements: [],
      });
    }
  } catch {
    // Non-fatal: ProfilePage and /api/auth/session synchronize profile state independently
  }

  return user;
}

/** Send a password-reset email */
export async function resetPassword(email) {
  const fbAuth = await requireFirebaseAuth();
  await sendPasswordResetEmail(fbAuth, email);
}

/** Sign out the current user and wipe local caches/session artifacts */
export async function logoutUser() {
  profileCache.clear();
  inFlightRequests.clear();
  clearClientAuthStorage();
  if (auth) {
    await signOut(auth);
  }
}

/**
 * Subscribe to auth-state changes.
 */
export function subscribeToAuthChanges(callback) {
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

/**
 * Returns the active Firebase ID Token for backend API authentication.
 */
export async function getFirebaseIdToken(forceRefresh = false) {
  if (!auth?.currentUser) return null;
  if (auth.currentUser.isAnonymous) return null;
  return await auth.currentUser.getIdToken(forceRefresh);
}

/**
 * Performs an authenticated fetch against the Express backend using
 * the active Firebase ID Token (Authorization: Bearer <idToken>).
 * Automatically refreshes expired tokens once and synchronizes logout on revoked/disabled accounts.
 */
export async function authorizedFetch(url, options = {}) {
  const targetUrl = resolveApiUrl(url);
  const token = await getFirebaseIdToken(false);
  const buildHeaders = (tok) => {
    const h = new Headers(options.headers || {});
    if (tok) {
      h.set('Authorization', `Bearer ${tok}`);
    }
    return h;
  };

  let res = await fetch(targetUrl, {
    ...options,
    headers: buildHeaders(token),
  });

  if (res.status === 401 && auth?.currentUser) {
    const body = await res.clone().json().catch(() => null);
    const code = body?.code || '';

    if (code === 'TOKEN_EXPIRED' || code === 'INVALID_TOKEN' || code === 'AUTH_REQUIRED') {
      try {
        const refreshedToken = await getFirebaseIdToken(true);
        if (refreshedToken) {
          res = await fetch(targetUrl, {
            ...options,
            headers: buildHeaders(refreshedToken),
          });
        }
      } catch {
        // Fall through to cleanup
      }
    }

    if (res.status === 401 || code === 'TOKEN_REVOKED') {
      await logoutUser().catch(() => {});
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('ieee:auth-expired', { detail: { code: code || 'UNAUTHORIZED' } }));
      }
    }
  } else if (res.status === 403 && auth?.currentUser) {
    const body = await res.clone().json().catch(() => null);
    if (body?.code === 'USER_DISABLED') {
      await logoutUser().catch(() => {});
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('ieee:auth-expired', { detail: { code: 'USER_DISABLED' } }));
      }
    }
  }

  return res;
}

// ─── User Profile Helpers (Firestore: users/{uid} with Client Cache & Deduplication) ───
const profileCache = new Map();
const inFlightRequests = new Map();
const FIRESTORE_TIMEOUT_MS = 2500;

async function raceFirestoreTimeout(promise, label = 'Firestore operation') {
  let timerId = null;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timerId = setTimeout(() => reject(new Error(`${label} timed out`)), FIRESTORE_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timerId !== null) clearTimeout(timerId);
  }
}

/** Create (or merge into) a user's profile document. */
export async function createUserProfile(uid, data) {
  const { fbDb, doc, setDoc, serverTimestamp } = await requireFirestore();
  profileCache.delete(uid);
  const { role: _ignoredRole, isQrVerified: _ignoredQr, ...safeData } = data || {};
  await raceFirestoreTimeout(
    setDoc(
      doc(fbDb, 'users', uid),
      { ...safeData, role: 'student', createdAt: serverTimestamp() },
      { merge: true }
    ),
    'createUserProfile'
  );
}

/** Fetch a user's profile document with 60-second in-memory caching and request deduplication. */
export async function getUserProfile(uid) {
  if (!uid || !app) return null;

  const cached = profileCache.get(uid);
  if (cached && Date.now() - cached.timestamp < 60000) {
    return cached.data;
  }

  if (inFlightRequests.has(uid)) {
    return inFlightRequests.get(uid);
  }

  const reqPromise = (async () => {
    try {
      const { fbDb, doc, getDoc } = await requireFirestore();
      const snap = await raceFirestoreTimeout(getDoc(doc(fbDb, 'users', uid)), 'getUserProfile');
      const data = snap.exists() ? snap.data() : null;
      profileCache.set(uid, { data, timestamp: Date.now() });
      return data;
    } finally {
      inFlightRequests.delete(uid);
    }
  })();

  inFlightRequests.set(uid, reqPromise);
  return reqPromise;
}

/** Update fields on a user profile document (creates if not exists, merges if exists). */
export async function updateUserProfile(uid, data) {
  const { fbDb, doc, setDoc, serverTimestamp } = await requireFirestore();
  profileCache.delete(uid);
  const { role: _ignoredRole, isQrVerified: _ignoredQr, ...safeData } = data || {};
  await raceFirestoreTimeout(
    setDoc(
      doc(fbDb, 'users', uid),
      { ...safeData, updatedAt: serverTimestamp() },
      { merge: true }
    ),
    'updateUserProfile'
  );
}

export { auth, db };

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

async function hasValidImageMagicBytes(file) {
  if (typeof file.slice !== 'function') return false;
  const buffer = await file.slice(0, 12).arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 4) return false;

  // PNG: 89 50 4E 47
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  // JPEG: FF D8 FF
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  // WebP: RIFF....WEBP
  const isWebp =
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;

  return isPng || isJpeg || isWebp;
}

const MAX_PHOTO_DATA_URL_LENGTH = 180000;

async function validateProfileImageFile(file) {
  if (!file || !ALLOWED_IMAGE_MIME_TYPES.has((file.type || '').toLowerCase())) {
    throw new Error('Please select a valid PNG, JPEG, or WebP image file.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image must be 5 MB or smaller.');
  }
  const validBytes = await hasValidImageMagicBytes(file);
  if (!validBytes) {
    throw new Error('File content does not match a valid PNG, JPEG, or WebP image.');
  }
}

/**
 * Validates, resizes (max 320px), and compresses an uploaded profile image into a
 * compact PNG/JPEG/WebP data URL so it can be persisted directly in the database.
 */
export async function prepareProfilePhotoDataUrl(file) {
  await validateProfileImageFile(file);

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not decode the selected image file.'));
      image.src = objectUrl;
    });

    const maxDim = 320;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable to process this image.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const formats = ['image/webp', 'image/jpeg'];
    const qualities = [0.85, 0.72, 0.58];
    for (const mime of formats) {
      for (const q of qualities) {
        const dataUrl = canvas.toDataURL(mime, q);
        if (dataUrl.startsWith(`data:${mime};base64,`) && dataUrl.length <= MAX_PHOTO_DATA_URL_LENGTH) {
          return dataUrl;
        }
      }
    }

    throw new Error('Image is still too large after compression. Please choose a simpler or smaller image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadProfilePicture(uid, file) {
  const { fbStorage, ref, uploadBytes, getDownloadURL } = await requireStorage();
  await validateProfileImageFile(file);

  const imageRef = ref(fbStorage, `profilePictures/${uid}`);
  await uploadBytes(imageRef, file, { contentType: file.type.toLowerCase() });

  return await getDownloadURL(imageRef);
}