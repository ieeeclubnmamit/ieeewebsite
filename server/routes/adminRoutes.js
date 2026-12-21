import express from 'express';
import os from 'os';
import { requireAuth, requireVerifiedEmail, requireAdmin } from '../middleware/authMiddleware.js';
import { writeLimiter } from '../middleware/rateLimiter.js';
import { syncFirebaseUserRoleClaim } from '../config/firebaseAdmin.js';
import {
  listUsers,
  updateUserRole,
  getEventRegistrations,
  updateEventRegistrationStatus,
  isUsingPostgres,
} from '../db/index.js';
import { getPostgresPoolMetrics } from '../db/postgres.js';
import { cacheService } from '../cache/cacheService.js';
import {
  stripControlChars,
  normalizeRole,
  VALID_ROLES,
  VALID_REGISTRATION_STATUSES,
} from '../utils/validation.js';

const router = express.Router();
const serverStartTime = Date.now();

// All administrative APIs strictly require verified Firebase auth + 'admin' role
router.use(requireAuth, requireVerifiedEmail, requireAdmin);

/**
 * GET /api/admin/users
 * Paginated directory of registered users.
 */
router.get('/users', async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const search = req.query.search ? stripControlChars(req.query.search).slice(0, 100) : '';

    const result = await listUsers({ page, limit, search });
    return res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/admin/users/:uid/role
 * Updates a user's RBAC role ('student' | 'event_coordinator' | 'admin').
 */
router.patch('/users/:uid/role', writeLimiter, async (req, res, next) => {
  try {
    const uid = stripControlChars(req.params.uid || '').slice(0, 128);
    const rawRole = stripControlChars(req.body?.role || '').toLowerCase();
    const role = normalizeRole(rawRole);

    if (!uid) {
      return res.status(400).json({ success: false, error: 'Valid user UID is required.' });
    }
    if (!role || !VALID_ROLES.includes(role)) {
      return res.status(400).json({
        success: false,
        error: `Invalid role. Allowed roles: ${VALID_ROLES.join(', ')}.`,
      });
    }
    if (uid === req.user.uid && role !== 'admin') {
      return res.status(400).json({
        success: false,
        error: 'Administrators cannot demote their own active admin role.',
      });
    }

    const updated = await updateUserRole(uid, role);
    if (!updated) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }

    await syncFirebaseUserRoleClaim(uid, role);
    await cacheService.del(`profile:${uid}`);
    console.info('[Admin Audit]', {
      action: 'UPDATE_ROLE',
      actorUid: req.user.uid,
      targetUid: uid,
      newRole: role,
    });

    return res.json({ success: true, user: updated });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/registrations
 * Lists all event registrations with optional filtering.
 */
router.get('/registrations', async (req, res, next) => {
  try {
    const eventId = req.query.eventId ? stripControlChars(req.query.eventId).slice(0, 128) : undefined;
    const usn = req.query.usn ? stripControlChars(req.query.usn).toUpperCase().slice(0, 64) : undefined;
    const email = req.query.email ? stripControlChars(req.query.email).toLowerCase().slice(0, 254) : undefined;

    const data = await getEventRegistrations({
      eventId,
      usn,
      email,
      page: req.query.page,
      limit: req.query.limit,
    });

    return res.json({ success: true, count: data.length, data });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/admin/registrations/:ticketId/status
 * Updates registration status (CONFIRMED, CANCELLED, CHECKED_IN).
 */
router.patch('/registrations/:ticketId/status', writeLimiter, async (req, res, next) => {
  try {
    const ticketId = stripControlChars(req.params.ticketId || '').slice(0, 128);
    const status = stripControlChars(req.body?.status || '').toUpperCase();

    if (!ticketId) {
      return res.status(400).json({ success: false, error: 'Valid ticketId is required.' });
    }
    if (!VALID_REGISTRATION_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        error: `Invalid status. Allowed values: ${VALID_REGISTRATION_STATUSES.join(', ')}.`,
      });
    }

    const updated = await updateEventRegistrationStatus(ticketId, status);
    if (!updated) {
      return res.status(404).json({ success: false, error: 'Registration ticket not found.' });
    }

    console.info('[Admin Audit]', {
      action: 'UPDATE_REGISTRATION_STATUS',
      actorUid: req.user.uid,
      ticketId,
      status,
    });

    return res.json({ success: true, registration: updated });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/admin/metrics
 * Protected system, database pool, and cache telemetry (not exposed publicly).
 */
router.get('/metrics', (_req, res) => {
  const memory = process.memoryUsage();
  return res.json({
    success: true,
    uptimeSeconds: Math.floor((Date.now() - serverStartTime) / 1000),
    system: {
      platform: process.platform,
      nodeVersion: process.version,
      cpuCores: os.cpus().length,
      freeMemoryMb: Math.round(os.freemem() / (1024 * 1024)),
      totalMemoryMb: Math.round(os.totalmem() / (1024 * 1024)),
      loadAverage: os.loadavg(),
    },
    process: {
      pid: process.pid,
      memoryRssMb: Math.round(memory.rss / (1024 * 1024)),
      heapUsedMb: Math.round(memory.heapUsed / (1024 * 1024)),
      heapTotalMb: Math.round(memory.heapTotal / (1024 * 1024)),
    },
    database: {
      driver: isUsingPostgres() ? 'postgresql' : 'memory-pool',
      postgresPool: getPostgresPoolMetrics(),
    },
    cache: cacheService.getMetrics(),
  });
});

export default router;
