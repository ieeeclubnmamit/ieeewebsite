import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { config } from '../config/env.js';
import { normalizeRole } from '../utils/validation.js';
import {
  initPostgresSchema,
  pingPostgres,
  closePostgresPool,
  ensurePostgresFirebaseUser,
  findPostgresUserByUid,
  updatePostgresUserProfile,
  updatePostgresUserRole,
  listPostgresUsers,
  createPostgresEventRegistration,
  getPostgresEventRegistrations,
  updatePostgresEventRegistrationStatus,
  findPostgresRegistrationByTicketId,
  getPostgresPoolMetrics,
} from './postgres.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, '../../data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const REGISTRATIONS_FILE = path.join(DATA_DIR, 'registrations.json');

/**
 * Concurrency Mutex Lock Manager
 * Prevents race conditions during simultaneous registrations or profile updates.
 */
class MutexManager {
  constructor() {
    this.locks = new Map();
  }

  async acquire(key, timeoutMs = 5000) {
    const startTime = Date.now();
    while (this.locks.has(key)) {
      if (Date.now() - startTime > timeoutMs) {
        throw new Error(`Lock acquisition timeout for key: ${key}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    this.locks.set(key, Date.now());
  }

  release(key) {
    this.locks.delete(key);
  }
}

/**
 * In-Memory / JSON-backed Fallback Database Pool (Single-Node Dev / Load Test)
 */
class DatabasePool {
  constructor(maxConnections = 20) {
    this.maxConnections = maxConnections;
    this.activeConnections = 0;
    this.mutex = new MutexManager();
    this.users = new Map();
    this.emailIndex = new Map();
    this.usnIndex = new Map();
    this.membershipIdIndex = new Map();
    this.registrations = [];
    this.ticketSeq = 100000;
    this.initialized = false;
    this.persistPromise = Promise.resolve();
  }

  ensureInitialized() {
    if (this.initialized || config.isTest || config.isProduction) {
      this.initialized = true;
      return;
    }
    this.initialized = true;
    this.init();
  }

  init() {
    if (config.isTest) return;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    if (fs.existsSync(USERS_FILE)) {
      try {
        const raw = fs.readFileSync(USERS_FILE, 'utf-8');
        const data = JSON.parse(raw);
        if (Array.isArray(data)) {
          for (const user of data) {
            this.indexUser(user);
          }
        }
      } catch (err) {
        console.error('[DatabasePool] Failed to parse existing users data:', err.message);
      }
    } else {
      fs.writeFileSync(USERS_FILE, JSON.stringify([], null, 2), 'utf-8');
    }

    if (fs.existsSync(REGISTRATIONS_FILE)) {
      try {
        const raw = fs.readFileSync(REGISTRATIONS_FILE, 'utf-8');
        const data = JSON.parse(raw);
        if (Array.isArray(data)) {
          this.registrations = data;
        }
      } catch (err) {
        console.error('[DatabasePool] Failed to parse existing registrations data:', err.message);
      }
    }
  }

  removeUserFromIndexes(user) {
    if (!user || !user.uid) return;
    if (user.email) {
      const key = user.email.toLowerCase();
      if (this.emailIndex.get(key) === user.uid) this.emailIndex.delete(key);
    }
    if (user.usn) {
      const key = user.usn.toUpperCase();
      if (this.usnIndex.get(key) === user.uid) this.usnIndex.delete(key);
    }
    if (user.membershipId) {
      const key = user.membershipId.toUpperCase();
      if (this.membershipIdIndex.get(key) === user.uid) this.membershipIdIndex.delete(key);
    }
  }

  indexUser(user) {
    if (!user || !user.uid) return;
    this.users.set(user.uid, user);
    if (user.email) this.emailIndex.set(user.email.toLowerCase(), user.uid);
    if (user.usn) this.usnIndex.set(user.usn.toUpperCase(), user.uid);
    if (user.membershipId) this.membershipIdIndex.set(user.membershipId.toUpperCase(), user.uid);
  }

  async acquireConnection(timeoutMs = 5000) {
    const startTime = Date.now();
    while (this.activeConnections >= this.maxConnections) {
      if (Date.now() - startTime > timeoutMs) {
        const err = new Error('Database connection pool exhausted. Please retry shortly.');
        err.status = 503;
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    this.activeConnections++;
    return {
      release: () => {
        this.activeConnections = Math.max(0, this.activeConnections - 1);
      },
    };
  }

  /**
   * Serialized atomic disk persistence — prevents concurrent tmp-file collisions
   */
  persistToDisk() {
    if (config.isTest) return this.persistPromise;
    this.persistPromise = this.persistPromise
      .then(async () => {
        const records = Array.from(this.users.values());
        const tempFile = `${USERS_FILE}.${process.pid}.tmp`;
        await fs.promises.writeFile(tempFile, JSON.stringify(records, null, 2), 'utf-8');
        await fs.promises.rename(tempFile, USERS_FILE);
      })
      .catch((err) => {
        console.error('[DatabasePool] Disk persistence error:', err.message);
      });
    return this.persistPromise;
  }

  persistRegistrationsToDisk() {
    if (config.isTest) return this.persistPromise;
    this.persistPromise = this.persistPromise
      .then(async () => {
        const tempFile = `${REGISTRATIONS_FILE}.${process.pid}.tmp`;
        await fs.promises.writeFile(tempFile, JSON.stringify(this.registrations, null, 2), 'utf-8');
        await fs.promises.rename(tempFile, REGISTRATIONS_FILE);
      })
      .catch((err) => {
        console.error('[DatabasePool] Registrations persistence error:', err.message);
      });
    return this.persistPromise;
  }

  async findUserByUid(uid) {
    const conn = await this.acquireConnection();
    try {
      const user = this.users.get(uid) || null;
      if (!user) return null;
      return {
        ...user,
        role: normalizeRole(user.role) || 'student',
      };
    } finally {
      conn.release();
    }
  }

  /**
   * Ensures a verified Firebase user has a single non-duplicated profile record.
   * Links any existing legacy record with the same verified email cleanly by UID.
   */
  async ensureFirebaseUser({ uid, email, name, photoURL, role = 'student' }) {
    const normalizedEmail = (email || '').toLowerCase().trim();
    const safeRole = normalizeRole(role) || 'student';
    const lockKey = normalizedEmail ? `user:${normalizedEmail}` : `user:${uid}`;
    await this.mutex.acquire(lockKey);
    try {
      const existing = this.users.get(uid);
      if (existing) {
        if (normalizedEmail) {
          for (const reg of this.registrations) {
            if (!reg.userUid && reg.email && reg.email.toLowerCase() === normalizedEmail) {
              reg.userUid = uid;
            }
          }
        }
        return {
          ...existing,
          role: normalizeRole(existing.role) || 'student',
          socials: existing.socials || { linkedin: '', github: '', instagram: '', website: '' },
          socialLinks: existing.socialLinks || existing.socials || { linkedin: '', github: '', instagram: '', website: '' },
        };
      }

      if (normalizedEmail && this.emailIndex.has(normalizedEmail)) {
        const legacyUid = this.emailIndex.get(normalizedEmail);
        const legacyUser = this.users.get(legacyUid);
        if (legacyUser) {
          this.removeUserFromIndexes(legacyUser);
          this.users.delete(legacyUid);
          const linkedUser = {
            ...legacyUser,
            uid,
            role: normalizeRole(legacyUser.role) || safeRole,
            photoURL: legacyUser.photoURL || photoURL || '',
            socials: legacyUser.socials || { linkedin: '', github: '', instagram: '', website: '' },
            socialLinks: legacyUser.socialLinks || legacyUser.socials || { linkedin: '', github: '', instagram: '', website: '' },
            updatedAt: new Date().toISOString(),
          };
          this.indexUser(linkedUser);
          for (const reg of this.registrations) {
            if (reg.userUid === legacyUid || (!reg.userUid && reg.email?.toLowerCase() === normalizedEmail)) {
              reg.userUid = uid;
            }
          }
          this.persistToDisk();
          this.persistRegistrationsToDisk();
          return linkedUser;
        }
      }

      const newUser = {
        uid,
        email: normalizedEmail,
        collegeEmail: normalizedEmail,
        name: (name || (normalizedEmail ? normalizedEmail.split('@')[0] : 'IEEE Member')).trim(),
        usn: '',
        branch: '',
        year: '',
        membershipId: '',
        subsection: 'Mangalore Subsection',
        validThrough: '31 December 2027',
        bio: '',
        photoURL: photoURL || '',
        skills: [],
        socials: { linkedin: '', github: '', instagram: '', website: '' },
        socialLinks: { linkedin: '', github: '', instagram: '', website: '' },
        achievements: [],
        role: safeRole,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      this.indexUser(newUser);
      if (normalizedEmail) {
        for (const reg of this.registrations) {
          if (!reg.userUid && reg.email && reg.email.toLowerCase() === normalizedEmail) {
            reg.userUid = uid;
          }
        }
      }
      this.persistToDisk();
      return newUser;
    } finally {
      this.mutex.release(lockKey);
    }
  }

  async updateUser(uid, updateData = {}) {
    const lockKey = `user:${uid}`;
    let locked = false;
    let conn = null;

    try {
      await this.mutex.acquire(lockKey);
      locked = true;
      conn = await this.acquireConnection();

      const existing = this.users.get(uid);
      if (!existing) {
        const err = new Error('Profile record not found.');
        err.status = 404;
        throw err;
      }

      const normalizedInput = { ...updateData };
      if (normalizedInput.socialLinks !== undefined && normalizedInput.socials === undefined) {
        normalizedInput.socials = normalizedInput.socialLinks;
      }

      const allowedKeys = [
        'name',
        'collegeEmail',
        'branch',
        'year',
        'usn',
        'membershipId',
        'subsection',
        'validThrough',
        'bio',
        'photoURL',
        'skills',
        'socials',
        'achievements',
      ];

      const sanitized = {};
      for (const key of allowedKeys) {
        if (normalizedInput[key] !== undefined) {
          if (key === 'name') {
            const val = String(normalizedInput.name || '').trim();
            if (!val) {
              const err = new Error('Name cannot be empty.');
              err.status = 400;
              throw err;
            }
            sanitized.name = val;
          } else if (key === 'usn') {
            const nextUsn = String(normalizedInput.usn || '').trim().toUpperCase();
            if (nextUsn) {
              const conflictUid = this.usnIndex.get(nextUsn);
              if (conflictUid && conflictUid !== uid) {
                const err = new Error('An account with this college USN already exists.');
                err.status = 409;
                throw err;
              }
            }
            sanitized.usn = nextUsn;
          } else if (key === 'collegeEmail') {
            sanitized.collegeEmail = String(normalizedInput.collegeEmail || '').trim().toLowerCase();
          } else if (key === 'skills' || key === 'achievements') {
            if (!Array.isArray(normalizedInput[key])) {
              const err = new Error(`${key} must be an array.`);
              err.status = 400;
              throw err;
            }
            sanitized[key] = normalizedInput[key];
          } else if (key === 'socials') {
            if (typeof normalizedInput.socials !== 'object' || normalizedInput.socials === null || Array.isArray(normalizedInput.socials)) {
              const err = new Error('socials must be an object.');
              err.status = 400;
              throw err;
            }
            sanitized.socials = normalizedInput.socials;
            sanitized.socialLinks = normalizedInput.socials;
          } else {
            sanitized[key] = typeof normalizedInput[key] === 'string' ? normalizedInput[key].trim() : normalizedInput[key];
          }
        }
      }

      this.removeUserFromIndexes(existing);
      const updated = {
        ...existing,
        ...sanitized,
        uid,
        updatedAt: new Date().toISOString(),
      };
      this.indexUser(updated);
      this.persistToDisk();
      return updated;
    } finally {
      if (conn) conn.release();
      if (locked) this.mutex.release(lockKey);
    }
  }

  async updateUserRole(uid, role) {
    const existing = this.users.get(uid);
    if (!existing) return null;
    const updated = {
      ...existing,
      role,
      updatedAt: new Date().toISOString(),
    };
    this.users.set(uid, updated);
    this.persistToDisk();
    return { uid: updated.uid, email: updated.email, role: updated.role, updated_at: updated.updatedAt };
  }

  async listUsers({ page = 1, limit = 20, search = '' } = {}) {
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const conn = await this.acquireConnection();
    try {
      let all = Array.from(this.users.values()).map(({ passwordHash: _, ...rest }) => ({
        ...rest,
        role: normalizeRole(rest.role) || 'student',
      }));
      if (search) {
        const s = search.toLowerCase();
        all = all.filter(
          (u) =>
            (u.name && u.name.toLowerCase().includes(s)) ||
            (u.email && u.email.toLowerCase().includes(s)) ||
            (u.usn && u.usn.toLowerCase().includes(s))
        );
      }

      const total = all.length;
      const startIndex = (safePage - 1) * safeLimit;
      const data = all.slice(startIndex, startIndex + safeLimit);

      return {
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil(total / safeLimit),
        data,
      };
    } finally {
      conn.release();
    }
  }

  async createEventRegistration(reg) {
    const lockKey = `event:${reg.eventId.toLowerCase()}`;
    await this.mutex.acquire(lockKey);
    try {
      const dup = this.registrations.find(
        (r) =>
          r.eventId.toLowerCase() === reg.eventId.toLowerCase() &&
          (r.usn.toUpperCase() === reg.usn.toUpperCase() ||
            r.email.toLowerCase() === reg.email.toLowerCase() ||
            (reg.userUid && r.userUid && r.userUid === reg.userUid))
      );
      if (dup) {
        const err = new Error('You have already registered for this event with this account, USN, or email.');
        err.status = 409;
        throw err;
      }

      let ticketId = reg.ticketId;
      if (!ticketId) {
        const cat = String(reg.categoryCode || 'EVT')
          .replace(/[^a-zA-Z0-9]/g, '')
          .toUpperCase()
          .slice(0, 3) || 'EVT';
        do {
          this.ticketSeq += 1;
          const seqPart = this.ticketSeq.toString(36).toUpperCase().padStart(4, '0');
          const randPart = crypto.randomBytes(3).toString('hex').toUpperCase();
          ticketId = `IEEE-${cat}-${seqPart}-${randPart}`;
        } while (this.registrations.some((r) => r.ticketId === ticketId));
      }

      const savedReg = {
        ...reg,
        ticketId,
      };
      this.registrations.unshift(savedReg);
      this.persistRegistrationsToDisk();
      return savedReg;
    } finally {
      this.mutex.release(lockKey);
    }
  }

  async getEventRegistrations({ eventId, usn, email, userUid, ownerEmail, ownerUsn, page = 1, limit = 100 } = {}) {
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 100));
    const startIndex = (safePage - 1) * safeLimit;
    return this.registrations
      .filter((r) => {
        if (eventId && r.eventId.toLowerCase() !== eventId.toLowerCase()) return false;
        if (usn && r.usn.toUpperCase() !== usn.toUpperCase()) return false;
        if (email && r.email.toLowerCase() !== email.toLowerCase()) return false;
        if (userUid || ownerEmail || ownerUsn) {
          const matchUid = userUid && r.userUid && r.userUid === userUid;
          const matchEmail = ownerEmail && r.email && r.email.toLowerCase() === ownerEmail.toLowerCase();
          const matchUsn = ownerUsn && r.usn && r.usn.toUpperCase() === ownerUsn.toUpperCase();
          if (!matchUid && !matchEmail && !matchUsn) return false;
        }
        return true;
      })
      .slice(startIndex, startIndex + safeLimit);
  }

  async updateEventRegistrationStatus(ticketId, status) {
    const idx = this.registrations.findIndex((r) => r.ticketId === ticketId);
    if (idx === -1) return null;
    this.registrations[idx] = { ...this.registrations[idx], status };
    this.persistRegistrationsToDisk();
    return this.registrations[idx];
  }

  async findEventRegistrationByTicketId(ticketId) {
    const upper = String(ticketId || '').trim().toUpperCase();
    return this.registrations.find((r) => String(r.ticketId || '').toUpperCase() === upper) || null;
  }

  resetForTests() {
    this.users.clear();
    this.emailIndex.clear();
    this.usnIndex.clear();
    this.membershipIdIndex.clear();
    this.registrations = [];
    this.ticketSeq = 100000;
  }

  getMetrics() {
    return {
      activeConnections: this.activeConnections,
      maxConnections: this.maxConnections,
      totalUsers: this.users.size,
      indexedEmails: this.emailIndex.size,
      indexedUsns: this.usnIndex.size,
      activeLocks: this.mutex.locks.size,
      totalRegistrations: this.registrations.length,
    };
  }
}

export const dbPool = new DatabasePool();

// ─── Unified Database Facade (PostgreSQL Mandatory in Production) ────
let usePostgres = false;
let initPromise = null;

export function resetDatabaseStateForTests() {
  if (!config.isTest) {
    throw new Error('resetDatabaseStateForTests is permitted only in test mode.');
  }
  usePostgres = false;
  initPromise = null;
  dbPool.resetForTests();
}

export async function initDatabase() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const mustUsePostgres = (config.isProduction && !config.isTest) || config.requirePostgres;

    if (!mustUsePostgres && process.env.USE_MEMORY_DB === 'true') {
      dbPool.ensureInitialized();
      usePostgres = false;
      console.log('[DB] USE_MEMORY_DB=true (non-production) — operating in local dev/test pool mode.');
      return false;
    }

    try {
      await pingPostgres(config.db.connectTimeoutMs);
      await initPostgresSchema();
      usePostgres = true;
      console.log('[DB] Connected to PostgreSQL primary database.');
      return true;
    } catch (err) {
      initPromise = null;
      if (mustUsePostgres) {
        console.error('[DB] PostgreSQL is required in this environment and is unavailable:', err?.code || 'DB_UNAVAILABLE');
        throw err;
      }
      dbPool.ensureInitialized();
      usePostgres = false;
      console.warn('[DB] PostgreSQL unavailable in development mode — using local dev DatabasePool.');
      return false;
    }
  })();
  return initPromise;
}

export function isUsingPostgres() {
  return usePostgres;
}

export async function ensureFirebaseUser(identity) {
  await initDatabase();
  return usePostgres ? ensurePostgresFirebaseUser(identity) : dbPool.ensureFirebaseUser(identity);
}

export async function findUserByUid(uid) {
  await initDatabase();
  return usePostgres ? findPostgresUserByUid(uid) : dbPool.findUserByUid(uid);
}

export async function updateUserProfile(uid, updateFields) {
  await initDatabase();
  return usePostgres ? updatePostgresUserProfile(uid, updateFields) : dbPool.updateUser(uid, updateFields);
}

export async function updateUserRole(uid, role) {
  await initDatabase();
  return usePostgres ? updatePostgresUserRole(uid, role) : dbPool.updateUserRole(uid, role);
}

export async function listUsers(opts) {
  await initDatabase();
  return usePostgres ? listPostgresUsers(opts) : dbPool.listUsers(opts);
}

export async function createEventRegistration(reg) {
  await initDatabase();
  return usePostgres
    ? createPostgresEventRegistration(reg)
    : dbPool.createEventRegistration(reg);
}

export async function getEventRegistrations(query) {
  await initDatabase();
  return usePostgres
    ? getPostgresEventRegistrations(query)
    : dbPool.getEventRegistrations(query);
}

export async function updateEventRegistrationStatus(ticketId, status) {
  await initDatabase();
  return usePostgres
    ? updatePostgresEventRegistrationStatus(ticketId, status)
    : dbPool.updateEventRegistrationStatus(ticketId, status);
}

export async function findEventRegistrationByTicketId(ticketId) {
  await initDatabase();
  return usePostgres
    ? findPostgresRegistrationByTicketId(ticketId)
    : dbPool.findEventRegistrationByTicketId(ticketId);
}

export async function checkDatabaseReady() {
  try {
    await initDatabase();
  } catch {
    return { ready: false, driver: 'postgresql', error: 'Database connection unavailable.' };
  }
  if (usePostgres) {
    try {
      await pingPostgres(1500);
      return { ready: true, driver: 'postgresql', metrics: getPostgresPoolMetrics() };
    } catch {
      return { ready: false, driver: 'postgresql', error: 'Database ping failed.', metrics: getPostgresPoolMetrics() };
    }
  }
  return { ready: true, driver: 'memory-pool', metrics: dbPool.getMetrics() };
}

export async function closeDatabase() {
  if (usePostgres) {
    await closePostgresPool();
  } else {
    await dbPool.persistPromise;
  }
}
