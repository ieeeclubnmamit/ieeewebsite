import express from 'express';
import { findUserByUid, updateUserProfile } from '../db/index.js';
import { cacheService } from '../cache/cacheService.js';
import {
  requireAuth,
  requireVerifiedEmail,
  requireSelfOrRoles,
} from '../middleware/authMiddleware.js';
import { writeLimiter } from '../middleware/rateLimiter.js';
import { config } from '../config/env.js';
import { validateProfileUpdatePayload } from '../utils/validation.js';

const router = express.Router();

function validateUidParam(req, res, next) {
  const { uid } = req.params;
  if (!uid || uid.length > 128) {
    return res.status(400).json({ success: false, error: 'Valid user UID parameter is required.' });
  }
  return next();
}

/**
 * GET /api/profile/:uid
 * Protected endpoint: only the profile owner or an administrator can read profile data.
 */
router.get(
  '/:uid',
  requireAuth,
  requireVerifiedEmail,
  validateUidParam,
  requireSelfOrRoles('admin'),
  async (req, res, next) => {
    try {
      const { uid } = req.params;
      const cacheKey = `profile:${uid}`;
      let safeProfile = await cacheService.get(cacheKey);
      let fromCache = true;

      if (!safeProfile) {
        fromCache = false;
        const user = await findUserByUid(uid);
        if (!user) {
          return res.status(404).json({ success: false, error: 'Profile not found.' });
        }
        const { passwordHash: _, ...rest } = user;
        safeProfile = rest;
        await cacheService.set(cacheKey, safeProfile, config.cacheTtlSeconds.profile);
      }

      return res.json({ success: true, profile: safeProfile, fromCache });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PUT /api/profile/:uid
 * Protected transactional profile update with strict ownership enforcement & cache invalidation.
 */
router.put(
  '/:uid',
  requireAuth,
  requireVerifiedEmail,
  validateUidParam,
  requireSelfOrRoles('admin'),
  writeLimiter,
  async (req, res, next) => {
    try {
      const { uid } = req.params;
      const isAdmin = req.user.role === 'admin';
      const sanitizedPayload = validateProfileUpdatePayload(req.body, { isAdmin });
      const updatedProfile = await updateUserProfile(uid, sanitizedPayload);

      await cacheService.del(`profile:${uid}`);

      return res.json({
        success: true,
        message: 'Profile updated successfully.',
        profile: updatedProfile,
      });
    } catch (err) {
      if (err.status === 400 || err.status === 404 || err.status === 409) {
        return res.status(err.status).json({ success: false, error: err.message });
      }
      next(err);
    }
  }
);

export default router;
