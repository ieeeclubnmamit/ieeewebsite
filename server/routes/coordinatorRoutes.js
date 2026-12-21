import express from 'express';
import {
  requireAuth,
  requireVerifiedEmail,
  requireCoordinatorOrAdmin,
} from '../middleware/authMiddleware.js';
import { writeLimiter } from '../middleware/rateLimiter.js';
import {
  getEventRegistrations,
  updateEventRegistrationStatus,
} from '../db/index.js';
import {
  stripControlChars,
  VALID_REGISTRATION_STATUSES,
} from '../utils/validation.js';

const router = express.Router();

// Accessible only to verified Event Coordinators and Administrators
router.use(requireAuth, requireVerifiedEmail, requireCoordinatorOrAdmin);

/**
 * GET /api/coordinator/registrations
 * Lists event attendee registrations for event check-in & coordination.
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
 * PATCH /api/coordinator/registrations/:ticketId/status
 * Allows Event Coordinators or Admins to check-in or update ticket status.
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

    console.info('[Coordinator Audit]', {
      action: 'UPDATE_REGISTRATION_STATUS',
      actorUid: req.user.uid,
      actorRole: req.user.role,
      ticketId,
      status,
    });

    return res.json({ success: true, registration: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
