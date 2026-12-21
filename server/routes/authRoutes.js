import express from 'express';
import { authLimiter } from '../middleware/rateLimiter.js';
import { optionalAuth, requireAuth, requireVerifiedEmail } from '../middleware/authMiddleware.js';
import { revokeFirebaseUserTokens } from '../config/firebaseAdmin.js';
import { isSecureRequest } from '../middleware/security.js';
import { config } from '../config/env.js';

const router = express.Router();

function clearLegacyAuthCookies(req, res) {
  const secure = config.isProduction || isSecureRequest(req);
  res.clearCookie('ieee_session', { httpOnly: true, secure, sameSite: 'strict', path: '/' });
  res.clearCookie('csrf_token', { httpOnly: false, secure, sameSite: 'strict', path: '/' });
  res.clearCookie('token', { httpOnly: true, secure, sameSite: 'lax', path: '/' });
  res.clearCookie('refreshToken', { httpOnly: true, secure, sameSite: 'lax', path: '/api/auth' });
}

/**
 * POST /api/auth/session (and /sync)
 * Verifies the client's Firebase ID Token via Firebase Admin SDK,
 * provisions/syncs the PostgreSQL profile idempotently, and returns the resolved user & RBAC role.
 */
function handleSessionSync(req, res) {
  clearLegacyAuthCookies(req, res);
  return res.json({
    success: true,
    user: req.user,
    authProvider: 'firebase',
  });
}

router.post('/session', authLimiter, requireAuth, requireVerifiedEmail, handleSessionSync);
router.post('/sync', authLimiter, requireAuth, requireVerifiedEmail, handleSessionSync);

/**
 * POST /api/auth/logout
 * Revokes Firebase refresh tokens via Firebase Admin SDK when an active Bearer token is supplied
 * and clears any legacy auth cookies.
 */
router.post('/logout', optionalAuth, async (req, res) => {
  if (req.user?.uid) {
    await revokeFirebaseUserTokens(req.user.uid);
  }
  clearLegacyAuthCookies(req, res);
  return res.json({
    success: true,
    revoked: Boolean(req.user?.uid),
    message: 'Signed out successfully.',
  });
});

/**
 * GET /api/auth/me
 * Returns the authenticated and email-verified Firebase user identity & RBAC role.
 */
router.get('/me', requireAuth, requireVerifiedEmail, (req, res) => {
  return res.json({
    success: true,
    user: req.user,
  });
});

/**
 * GET /api/auth/status
 * Returns authentication + email-verification status for an authenticated Firebase user
 * (allows unverified users to inspect verification status).
 */
router.get('/status', requireAuth, (req, res) => {
  return res.json({
    success: true,
    authenticated: true,
    emailVerified: Boolean(req.user.emailVerified),
    role: req.user.role,
    uid: req.user.uid,
    email: req.user.email,
  });
});

export default router;
