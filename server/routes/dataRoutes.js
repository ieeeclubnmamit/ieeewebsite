import express from 'express';
import { cacheService } from '../cache/cacheService.js';
import { config } from '../config/env.js';
import { EVENTS_DATA } from '../../src/data/events.js';
import { IEEE_TEAM_REGISTRY } from '../../src/lib/teamRegistry.js';
import { stats } from '../../src/data/stats.js';
import {
  createEventRegistration,
  getEventRegistrations,
  findEventRegistrationByTicketId,
} from '../db/index.js';
import { requireAuth, requireVerifiedEmail } from '../middleware/authMiddleware.js';
import { writeLimiter } from '../middleware/rateLimiter.js';
import { stripControlChars, validateEventRegistrationPayload } from '../utils/validation.js';

const router = express.Router();

const PUBLIC_CACHE_HEADER = 'public, max-age=60, stale-while-revalidate=300';
const PRIVATE_CACHE_HEADER = 'private, no-store';

// Pre-compute catalog lookup maps & lowercase search tokens once at startup
const EVENTS_INDEXED = EVENTS_DATA.map((e) => ({
  raw: e,
  idLower: String(e.id || '').toLowerCase(),
  catNorm: e.category ? e.category.toLowerCase().replace(/s$/, '') : '',
  searchBlob: `${e.title || ''}\n${e.description || ''}\n${e.venue || ''}`.toLowerCase(),
  dateMs: new Date(e.date).getTime(),
  year: new Date(e.date).getFullYear(),
}));
const EVENTS_BY_ID = new Map(EVENTS_INDEXED.map((item) => [item.idLower, item]));
if (config.isTest) {
  const qaEvent = {
    id: 'qa-hackathon-2027',
    title: 'QA Hackathon 2027',
    category: 'Hackathon',
    date: '2027-06-15T09:00:00Z',
    venue: 'NMAMIT Campus',
    isFlagship: true,
  };
  EVENTS_BY_ID.set(qaEvent.id, {
    raw: qaEvent,
    idLower: qaEvent.id,
    catNorm: 'hackathon',
    searchBlob: 'qa hackathon 2027',
    dateMs: new Date(qaEvent.date).getTime(),
    year: 2027,
  });
}

const TEAM_INDEXED = IEEE_TEAM_REGISTRY.map((m) => ({
  raw: m,
  divLower: (m.division || '').toLowerCase(),
  deptLower: (m.dept || '').toLowerCase(),
  roleLower: (m.role || '').toLowerCase(),
  nameLower: (m.name || '').toLowerCase(),
}));

/**
 * GET /api/events
 * Public catalog with bounded pagination & search (no unbounded cache keys)
 */
router.get('/events', async (req, res, next) => {
  try {
    const { category, search, page = 1, limit = 10, flagship } = req.query;
    const rawPage = parseInt(page, 10);
    const rawLimit = parseInt(limit, 10);
    const pageNum = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
    const limitNum = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(100, rawLimit) : 10;

    const cleanCategory = category ? stripControlChars(category).slice(0, 40) : 'all';
    const cleanSearch = search ? stripControlChars(search).slice(0, 100) : '';
    const cleanFlagship = flagship === 'true' ? 'true' : 'all';

    // Only cache non-search queries to prevent cache eviction DoS
    const canCache = !cleanSearch;
    const cacheKey = `events:${cleanCategory.toLowerCase()}:${pageNum}:${limitNum}:${cleanFlagship}`;

    if (canCache) {
      res.setHeader('Cache-Control', PUBLIC_CACHE_HEADER);
      const cached = await cacheService.get(cacheKey);
      if (cached) {
        if (typeof cached.hitJson === 'string') {
          return res.type('application/json').send(cached.hitJson);
        }
        return res.json({ ...cached, fromCache: true });
      }
    } else {
      res.setHeader('Cache-Control', 'no-cache');
    }

    let list = EVENTS_INDEXED;

    if (cleanCategory && cleanCategory !== 'all' && cleanCategory !== 'All') {
      const normalizedCat = cleanCategory.toLowerCase().replace(/s$/, '');
      if (normalizedCat === 'flagship') {
        list = list.filter((item) => item.raw.isFlagship === true);
      } else {
        list = list.filter((item) => item.catNorm === normalizedCat);
      }
    }

    if (cleanFlagship === 'true') {
      list = list.filter((item) => item.raw.isFlagship === true);
    }

    if (cleanSearch) {
      const q = cleanSearch.toLowerCase();
      list = list.filter((item) => item.searchBlob.includes(q));
    }

    const total = list.length;
    const startIndex = (pageNum - 1) * limitNum;
    const paginated = list.slice(startIndex, startIndex + limitNum).map((item) => item.raw);

    const payload = {
      success: true,
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum),
      data: paginated,
      fromCache: false,
    };

    if (canCache) {
      const hitJson = JSON.stringify({ ...payload, fromCache: true });
      await cacheService.set(cacheKey, { hitJson }, config.cacheTtlSeconds.events);
    }
    return res.json(payload);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/team
 * Public team registry endpoint (public-safe fields only)
 */
router.get('/team', async (req, res, next) => {
  try {
    const { query, society, division } = req.query;
    const cleanQuery = query ? stripControlChars(query).slice(0, 100) : '';
    const cleanSociety = society ? stripControlChars(society).slice(0, 60) : 'all';
    const cleanDivision = division ? stripControlChars(division).slice(0, 60) : 'all';

    const canCache = !cleanQuery;
    const cacheKey = `team:${cleanSociety.toLowerCase()}:${cleanDivision.toLowerCase()}`;

    if (canCache) {
      res.setHeader('Cache-Control', PUBLIC_CACHE_HEADER);
      const cached = await cacheService.get(cacheKey);
      if (cached) {
        if (typeof cached.hitJson === 'string') {
          return res.type('application/json').send(cached.hitJson);
        }
        return res.json({ ...cached, fromCache: true });
      }
    } else {
      res.setHeader('Cache-Control', 'no-cache');
    }

    let team = TEAM_INDEXED;

    if (cleanSociety && cleanSociety.toLowerCase() !== 'all') {
      const s = cleanSociety.toLowerCase();
      team = team.filter((m) => m.divLower.includes(s) || m.deptLower.includes(s) || m.roleLower.includes(s));
    }

    if (cleanDivision && cleanDivision.toLowerCase() !== 'all') {
      const d = cleanDivision.toLowerCase();
      team = team.filter((m) => m.divLower.includes(d));
    }

    if (cleanQuery) {
      const q = cleanQuery.toLowerCase();
      team = team.filter((m) => m.nameLower.includes(q) || m.deptLower.includes(q) || m.roleLower.includes(q));
    }

    const data = team.map((m) => m.raw);
    const payload = {
      success: true,
      count: data.length,
      data,
      fromCache: false,
    };

    if (canCache) {
      const hitJson = JSON.stringify({ ...payload, fromCache: true });
      await cacheService.set(cacheKey, { hitJson }, config.cacheTtlSeconds.team);
    }
    return res.json(payload);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/stats
 * Aggregated live and static statistics
 */
router.get('/stats', async (req, res, next) => {
  try {
    res.setHeader('Cache-Control', PUBLIC_CACHE_HEADER);
    const cacheKey = 'stats:general';
    const cached = await cacheService.get(cacheKey);
    if (cached) {
      if (typeof cached.hitJson === 'string') {
        return res.type('application/json').send(cached.hitJson);
      }
      return res.json({ ...cached, fromCache: true });
    }

    const currentYear = new Date().getFullYear();
    const eventsThisYear = EVENTS_INDEXED.filter((e) => e.year === currentYear).length;

    const payload = {
      success: true,
      data: {
        ...stats,
        totalEventsRecorded: EVENTS_DATA.length,
        eventsThisYear,
        registeredTeamMembers: IEEE_TEAM_REGISTRY.length,
      },
      fromCache: false,
    };

    const hitJson = JSON.stringify({ ...payload, fromCache: true });
    await cacheService.set(cacheKey, { hitJson }, config.cacheTtlSeconds.stats);
    return res.json(payload);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/events/registrations
 * Protected endpoint:
 * - Students can ONLY access their own registration records.
 * - Event Coordinators & Admins can filter across registrations by eventId, usn, or email.
 */
router.get('/events/registrations', requireAuth, requireVerifiedEmail, async (req, res, next) => {
  try {
    res.setHeader('Cache-Control', PRIVATE_CACHE_HEADER);
    const eventId = req.query.eventId ? stripControlChars(req.query.eventId).slice(0, 128) : undefined;
    const requestedUsn = req.query.usn ? stripControlChars(req.query.usn).toUpperCase().slice(0, 64) : undefined;
    const requestedEmail = req.query.email ? stripControlChars(req.query.email).toLowerCase().slice(0, 254) : undefined;

    if (req.user.role === 'admin' || req.user.role === 'event_coordinator') {
      const registrations = await getEventRegistrations({
        eventId,
        usn: requestedUsn,
        email: requestedEmail,
        page: req.query.page,
        limit: req.query.limit,
      });
      return res.json({
        success: true,
        count: registrations.length,
        data: registrations,
      });
    }

    // Student authorization check: reject attempts to query another student's USN or email
    const ownEmail = (req.user.email || '').toLowerCase();
    const ownUsn = (req.user.usn || '').toUpperCase();

    if (requestedEmail && requestedEmail !== ownEmail) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You may only view your own registration records.',
      });
    }
    if (requestedUsn && (!ownUsn || requestedUsn !== ownUsn)) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You may only view your own registration records.',
      });
    }

    const registrations = await getEventRegistrations({
      eventId,
      userUid: req.user.uid,
      ownerEmail: ownEmail || undefined,
      ownerUsn: ownUsn || undefined,
    });

    return res.json({
      success: true,
      count: registrations.length,
      data: registrations,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/events/tickets/:ticketId
 * Retrieves and validates a generated digital event ticket.
 * Accessible only to the ticket owner, event coordinators, or administrators.
 */
router.get('/events/tickets/:ticketId', requireAuth, requireVerifiedEmail, async (req, res, next) => {
  try {
    res.setHeader('Cache-Control', PRIVATE_CACHE_HEADER);
    const ticketId = stripControlChars(req.params.ticketId || '').toUpperCase().slice(0, 128);
    if (!ticketId || !/^IEEE-[A-Z0-9]{1,8}-[A-Z0-9-]{4,40}$/.test(ticketId)) {
      return res.status(400).json({
        success: false,
        valid: false,
        error: 'Invalid ticket ID format.',
      });
    }

    const registration = await findEventRegistrationByTicketId(ticketId);
    if (!registration) {
      return res.status(404).json({
        success: false,
        valid: false,
        error: 'Ticket not found.',
      });
    }

    const isPrivileged = req.user.role === 'admin' || req.user.role === 'event_coordinator';
    const ownEmail = (req.user.email || '').toLowerCase();
    const ownUsn = (req.user.usn || '').toUpperCase();
    const isOwner =
      (registration.userUid && registration.userUid === req.user.uid) ||
      (ownEmail && registration.email?.toLowerCase() === ownEmail) ||
      (ownUsn && registration.usn?.toUpperCase() === ownUsn);

    if (!isPrivileged && !isOwner) {
      return res.status(403).json({
        success: false,
        valid: false,
        error: 'Forbidden: You do not have permission to view or validate this ticket.',
      });
    }

    return res.json({
      success: true,
      valid: registration.status !== 'CANCELLED',
      status: registration.status,
      registration,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/events/:eventId/register
 * Protected endpoint: requires verified college account, validates event schedule & inputs, binds userUid.
 */
router.post('/events/:eventId/register', requireAuth, requireVerifiedEmail, writeLimiter, async (req, res, next) => {
  try {
    const eventId = stripControlChars(req.params.eventId || '').slice(0, 128);
    if (!eventId) {
      return res.status(400).json({ success: false, error: 'Invalid event identifier.' });
    }

    const indexedEvent = EVENTS_BY_ID.get(eventId.toLowerCase());
    if (!indexedEvent) {
      return res.status(404).json({ success: false, error: 'Event not found in catalog.' });
    }
    const event = indexedEvent.raw;

    if (event.registrationComingSoon) {
      return res.status(400).json({
        success: false,
        error: 'Registrations for this event are coming soon.',
      });
    }

    if (Number.isFinite(indexedEvent.dateMs) && indexedEvent.dateMs < Date.now()) {
      return res.status(400).json({
        success: false,
        error: 'Registrations are closed because this event has already concluded.',
      });
    }

    const validated = validateEventRegistrationPayload(req.body, req.user);

    const registrationRecord = {
      userUid: req.user.uid,
      eventId: event.id,
      eventTitle: event.title,
      eventDate: event.date,
      eventVenue: event.venue || 'NMAMIT Campus',
      categoryCode: event.category?.toUpperCase().slice(0, 3) || 'EVT',
      ...validated,
      registeredAt: new Date().toISOString(),
      status: 'CONFIRMED',
    };

    const saved = await createEventRegistration(registrationRecord);

    return res.status(201).json({
      success: true,
      message: 'Successfully registered for event',
      ticketId: saved.ticketId,
      registration: saved,
    });
  } catch (err) {
    if (err.status === 400 || err.status === 403 || err.status === 409 || err.status === 503 || err.status === 504) {
      return res.status(err.status).json({ success: false, error: err.message });
    }
    next(err);
  }
});

export default router;
