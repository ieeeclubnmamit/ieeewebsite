import { config } from '../config/env.js';
import { ensureFirebaseUser, findUserByUid } from '../db/index.js';
import { verifyFirebaseIdToken } from '../config/firebaseAdmin.js';
import { isCollegeEmail, normalizeRole } from '../utils/validation.js';

function sanitizeUserRecord(user) {
  if (!user) return null;
  const { passwordHash: _, ...safeUser } = user;
  return safeUser;
}

function resolveEffectiveRole(uid, email, claims, dbRole) {
  const lowerEmail = email ? email.toLowerCase() : '';
  if (
    config.adminUids.has(uid) ||
    (lowerEmail && config.adminEmails.has(lowerEmail)) ||
    claims?.admin === true ||
    normalizeRole(claims?.role) === 'admin'
  ) {
    return 'admin';
  }
  if (
    config.coordinatorUids.has(uid) ||
    (lowerEmail && config.coordinatorEmails.has(lowerEmail)) ||
    claims?.eventCoordinator === true ||
    claims?.coordinator === true ||
    normalizeRole(claims?.role) === 'event_coordinator'
  ) {
    return 'event_coordinator';
  }
  const normalizedDbRole = normalizeRole(dbRole);
  if (normalizedDbRole) {
    return normalizedDbRole;
  }
  return 'student';
}

function isPrivilegedIdentity(uid, email, claims) {
  const lowerEmail = email ? email.toLowerCase() : '';
  return Boolean(
    config.adminUids.has(uid) ||
      (lowerEmail && config.adminEmails.has(lowerEmail)) ||
      config.coordinatorUids.has(uid) ||
      (lowerEmail && config.coordinatorEmails.has(lowerEmail)) ||
      claims?.admin === true ||
      claims?.eventCoordinator === true ||
      claims?.coordinator === true
  );
}

function extractBearerToken(req) {
  const header = req.headers?.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

async function authenticateFirebaseRequest(req) {
  const bearerToken = extractBearerToken(req);
  if (!bearerToken) {
    const err = new Error('Unauthorized: Firebase Authentication Bearer token required.');
    err.status = 401;
    err.code = 'AUTH_REQUIRED';
    throw err;
  }

  const fbIdentity = await verifyFirebaseIdToken(bearerToken);
  const privileged = isPrivilegedIdentity(fbIdentity.uid, fbIdentity.email, fbIdentity.claims);
  const domainAllowed = privileged || isCollegeEmail(fbIdentity.email);

  let dbUser = await findUserByUid(fbIdentity.uid);

  // Only provision/link local database accounts once email is verified and domain/privilege checks pass
  if (fbIdentity.emailVerified && domainAllowed) {
    const bootstrapRole = resolveEffectiveRole(fbIdentity.uid, fbIdentity.email, fbIdentity.claims, dbUser?.role);
    dbUser = await ensureFirebaseUser({
      uid: fbIdentity.uid,
      email: fbIdentity.email,
      name: fbIdentity.name,
      photoURL: fbIdentity.picture,
      role: bootstrapRole,
    });
  }

  const role = resolveEffectiveRole(fbIdentity.uid, fbIdentity.email, fbIdentity.claims, dbUser?.role);
  const sanitizedDb = sanitizeUserRecord(dbUser);

  return {
    ...(sanitizedDb || {}),
    uid: fbIdentity.uid,
    email: fbIdentity.email || sanitizedDb?.email || '',
    name: sanitizedDb?.name || fbIdentity.name || '',
    photoURL: sanitizedDb?.photoURL || fbIdentity.picture || '',
    emailVerified: fbIdentity.emailVerified,
    signInProvider: fbIdentity.signInProvider,
    role,
  };
}

/**
 * Verifies a Firebase Authentication ID Token from `Authorization: Bearer <idToken>`
 * and attaches the resolved user identity & RBAC role to `req.user`.
 */
export async function requireAuth(req, res, next) {
  try {
    req.user = await authenticateFirebaseRequest(req);
    return next();
  } catch (err) {
    const status = err.status === 403 || err.status === 500 ? err.status : 401;
    return res.status(status).json({
      success: false,
      error: status === 500 ? 'Authentication service unavailable.' : err.message || 'Unauthorized.',
      ...(err.code ? { code: err.code } : {}),
    });
  }
}

/**
 * Enforces that the authenticated Firebase user has a verified college email address
 * (unless explicitly configured as a privileged admin/coordinator).
 */
export function requireVerifiedEmail(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Authentication required.',
      code: 'AUTH_REQUIRED',
    });
  }

  if (!req.user.emailVerified) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Please verify your college email address before continuing.',
      code: 'EMAIL_NOT_VERIFIED',
    });
  }

  const isPrivilegedRole = req.user.role === 'admin' || req.user.role === 'event_coordinator';
  if (!isPrivilegedRole && !isCollegeEmail(req.user.email)) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Access requires a verified @nmamit.in email address.',
      code: 'DOMAIN_NOT_ALLOWED',
    });
  }

  return next();
}

/**
 * Combined middleware chain: authenticated Firebase token + verified college email.
 */
export const requireVerifiedAuth = [requireAuth, requireVerifiedEmail];

/**
 * Attaches req.user if a valid Firebase ID token is present; ignores absent/invalid tokens.
 */
export async function optionalAuth(req, _res, next) {
  try {
    if (extractBearerToken(req)) {
      req.user = await authenticateFirebaseRequest(req);
    }
  } catch {
    req.user = undefined;
  }
  return next();
}

/**
 * Role-Based Access Control (RBAC) middleware.
 * Supports canonical roles ('student', 'event_coordinator', 'admin') and legacy aliases.
 */
export function requireRole(...allowedRoles) {
  const normalizedAllowed = new Set(allowedRoles.map(normalizeRole).filter(Boolean));
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Authentication required.',
        code: 'AUTH_REQUIRED',
      });
    }
    const userRole = normalizeRole(req.user.role) || 'student';
    if (!normalizedAllowed.has(userRole)) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Insufficient permissions for this resource.',
        code: 'FORBIDDEN_ROLE',
      });
    }
    return next();
  };
}

/**
 * Resource ownership or privileged-role guard (expects `:uid` param by default).
 */
export function requireSelfOrRoles(...privilegedRoles) {
  const allowed = new Set(privilegedRoles.map(normalizeRole).filter(Boolean));
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Authentication required.',
        code: 'AUTH_REQUIRED',
      });
    }
    const targetUid = req.params?.uid;
    const userRole = normalizeRole(req.user.role) || 'student';
    if ((targetUid && req.user.uid === targetUid) || allowed.has(userRole)) {
      return next();
    }
    return res.status(403).json({
      success: false,
      error: 'Forbidden: You do not have permission to access this user resource.',
      code: 'FORBIDDEN_OWNER',
    });
  };
}

export const requireCoordinatorOrAdmin = requireRole('event_coordinator', 'admin');
export const requireAdmin = requireRole('admin');
