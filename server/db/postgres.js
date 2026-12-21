import pg from 'pg';
import crypto from 'crypto';
import os from 'os';
import { config } from '../config/env.js';
import { normalizeRole } from '../utils/validation.js';
import { applyPostgresMigrations } from './migrations.js';

const { Pool } = pg;

function calculatePoolSize() {
  const maxDbConnections = Math.max(10, parseInt(process.env.DB_MAX_CONNECTIONS || '100', 10) || 100);
  const reservedConnections = Math.max(1, parseInt(process.env.DB_RESERVED_CONNECTIONS || '5', 10) || 5);
  const defaultWorkers = process.env.CLUSTER_MODE === 'true' ? os.cpus().length : 1;
  const totalWorkers = Math.max(1, parseInt(process.env.BACKEND_WORKERS || String(defaultWorkers), 10) || 1);

  const available = Math.max(5, maxDbConnections - reservedConnections);
  const calculated = Math.max(2, Math.floor(available / totalWorkers));
  const configured = parseInt(process.env.DB_POOL_MAX || String(calculated), 10);

  return Number.isFinite(configured) && configured > 0 ? Math.min(configured, calculated) : calculated;
}

const poolSize = calculatePoolSize();

const poolConfig = {
  max: poolSize,
  idleTimeoutMillis: config.db.idleTimeoutMs,
  connectionTimeoutMillis: config.db.connectTimeoutMs,
  statement_timeout: config.db.statementTimeoutMs,
  lock_timeout: config.db.lockTimeoutMs,
  query_timeout: config.db.queryTimeoutMs,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
  allowExitOnIdle: config.isTest,
};

if (process.env.DATABASE_URL) {
  poolConfig.connectionString = process.env.DATABASE_URL;
  if (config.isProduction && !process.env.DATABASE_URL.includes('localhost')) {
    const sslOptions = {
      rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== 'false',
    };
    if (process.env.PGSSL_CA) {
      sslOptions.ca = process.env.PGSSL_CA.replace(/\\n/g, '\n');
    }
    poolConfig.ssl = sslOptions;
  }
} else {
  poolConfig.host = process.env.PGHOST || 'localhost';
  poolConfig.port = parseInt(process.env.PGPORT || '5432', 10);
  poolConfig.database = process.env.PGDATABASE || 'ieee_website';
  poolConfig.user = process.env.PGUSER || 'postgres';
  if (process.env.PGPASSWORD) {
    poolConfig.password = process.env.PGPASSWORD;
  }
}

export const pool = new Pool(poolConfig);

let testPoolOverride = null;

function activePool() {
  return config.isTest && testPoolOverride ? testPoolOverride : pool;
}

/**
 * Allows automated tests to inject a simulated PostgreSQL pool/client
 * for transaction rollback, concurrency, and failure-mode verification.
 */
export function setPostgresPoolForTests(mockPool) {
  if (!config.isTest) {
    throw new Error('Test pool override is restricted to test environment.');
  }
  testPoolOverride = mockPool;
}

export function sanitizePgError(err, fallbackMessage = 'Database operation failed.') {
  if (!err) {
    const safeErr = new Error(fallbackMessage);
    safeErr.status = 500;
    return safeErr;
  }
  if (err.expose && err.status && err.status < 500) {
    return err;
  }

  const code = String(err.code || '').toUpperCase();
  if (code === '23505') {
    const conflict = new Error('A duplicate record conflict occurred.');
    conflict.status = 409;
    conflict.expose = true;
    return conflict;
  }
  if (code === '23503' || code === '23514' || code === '22P02' || code === '23502') {
    const badReq = new Error('Submitted data violates database integrity rules.');
    badReq.status = 400;
    badReq.expose = true;
    return badReq;
  }
  if (code === '57014' || code === '55P03') {
    const timeoutErr = new Error('Database operation timed out. Please retry shortly.');
    timeoutErr.status = 504;
    timeoutErr.expose = true;
    return timeoutErr;
  }
  if (
    code.startsWith('08') ||
    code.startsWith('57P') ||
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    code === 'ENOTFOUND' ||
    code === 'ECONNRESET'
  ) {
    const unavail = new Error('Database service is temporarily unavailable.');
    unavail.status = 503;
    unavail.expose = true;
    return unavail;
  }

  const sanitized = new Error(fallbackMessage);
  sanitized.status = 500;
  sanitized.code = code || 'DB_ERROR';
  return sanitized;
}

// Handle idle client errors cleanly without exposing connection strings or credentials
pool.on('error', (err) => {
  console.error('[PostgreSQL Pool] Unexpected error on idle client:', err?.code || 'IDLE_CLIENT_ERROR');
});

/**
 * ACID Transaction Helper with safe rollback & dirty-client disposal on broken connections.
 */
export async function withTransaction(callback, { isolationLevel } = {}) {
  const p = activePool();
  const client = await p.connect();
  let dirty = false;
  try {
    if (isolationLevel) {
      await client.query(`BEGIN ISOLATION LEVEL ${isolationLevel}`);
    } else {
      await client.query('BEGIN');
    }
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      dirty = true;
    }
    throw err;
  } finally {
    client.release(dirty);
  }
}

export async function initPostgresSchema() {
  try {
    await applyPostgresMigrations(activePool());
    console.log('[PostgreSQL] Database migrations and indexes verified successfully.');
  } catch (err) {
    console.error('[PostgreSQL] Schema migration error:', err?.code || 'MIGRATION_ERROR');
    throw sanitizePgError(err, 'Failed to initialize database schema.');
  }
}

function formatProfileRow(row) {
  if (!row) return null;
  const socials = row.socials || { linkedin: '', github: '', instagram: '', website: '' };
  return {
    ...row,
    role: normalizeRole(row.role) || 'student',
    socials,
    socialLinks: row.socialLinks || socials,
  };
}

function escapeLikePattern(str) {
  return String(str || '').replace(/[\\%_]/g, '\\$&');
}

function isPrivilegedRole(role) {
  return role === 'admin' || role === 'event_coordinator';
}

/**
 * Ensures a verified Firebase user has a single, non-duplicated PostgreSQL user & profile record.
 * - Matches by Firebase UID first.
 * - Links legacy rows matching the same verified email cleanly inside a transaction via ON UPDATE CASCADE.
 * - Preserves all existing user profile fields and event registrations.
 */
export async function ensurePostgresFirebaseUser({ uid, email, name, photoURL, role = 'student' }) {
  const normalizedEmail = (email || '').toLowerCase().trim();
  const safeName = (name || (normalizedEmail ? normalizedEmail.split('@')[0] : 'IEEE Member')).trim();
  const safeRole = normalizeRole(role) || 'student';

  try {
    return await withTransaction(async (client) => {
      const existingByUid = await client.query(
        `SELECT u.uid, u.email, u.role, u.created_at, u.updated_at,
                p.name, p.college_email as "collegeEmail", p.usn, p.branch, p.year, p.membership_id as "membershipId",
                p.subsection, p.valid_through as "validThrough",
                p.bio, p.photo_url as "photoURL", p.skills, p.socials, p.achievements
         FROM users u
         LEFT JOIN profiles p ON u.uid = p.user_uid
         WHERE u.uid = $1
         LIMIT 1`,
        [uid]
      );

      if (existingByUid.rows.length > 0) {
        const row = existingByUid.rows[0];
        if (!row.name) {
          await client.query(
            `INSERT INTO profiles (user_uid, name, college_email, photo_url)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (user_uid) DO NOTHING`,
            [uid, safeName, normalizedEmail, photoURL || '']
          );
        }
        if (isPrivilegedRole(safeRole) && normalizeRole(row.role) !== safeRole) {
          await client.query(`UPDATE users SET role = $2, updated_at = CURRENT_TIMESTAMP WHERE uid = $1`, [uid, safeRole]);
          row.role = safeRole;
        }
        if (normalizedEmail) {
          await client.query(
            `UPDATE event_registrations SET user_uid = $1 WHERE lower(email) = lower($2) AND user_uid IS NULL`,
            [uid, normalizedEmail]
          );
        }
        return formatProfileRow(row);
      }

      if (normalizedEmail) {
        const existingByEmail = await client.query(
          `SELECT u.uid, u.role FROM users u WHERE lower(u.email) = lower($1) LIMIT 1 FOR UPDATE`,
          [normalizedEmail]
        );

        if (existingByEmail.rows.length > 0) {
          const legacyUid = existingByEmail.rows[0].uid;
          const legacyRole = normalizeRole(existingByEmail.rows[0].role) || 'student';
          const resolvedRole = isPrivilegedRole(safeRole) ? safeRole : legacyRole;

          if (legacyUid !== uid) {
            await client.query(
              `UPDATE users SET uid = $1, role = $3, updated_at = CURRENT_TIMESTAMP WHERE uid = $2`,
              [uid, legacyUid, resolvedRole]
            );
          } else if (isPrivilegedRole(safeRole) && legacyRole !== safeRole) {
            await client.query(
              `UPDATE users SET role = $2, updated_at = CURRENT_TIMESTAMP WHERE uid = $1`,
              [uid, resolvedRole]
            );
          }

          await client.query(
            `INSERT INTO profiles (user_uid, name, college_email, photo_url)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (user_uid) DO NOTHING`,
            [uid, safeName, normalizedEmail, photoURL || '']
          );
          await client.query(
            `UPDATE event_registrations SET user_uid = $1 WHERE lower(email) = lower($2) AND user_uid IS NULL`,
            [uid, normalizedEmail]
          );

          const linked = await client.query(
            `SELECT u.uid, u.email, u.role, u.created_at, u.updated_at,
                    p.name, p.college_email as "collegeEmail", p.usn, p.branch, p.year, p.membership_id as "membershipId",
                    p.subsection, p.valid_through as "validThrough",
                    p.bio, p.photo_url as "photoURL", p.skills, p.socials, p.achievements
             FROM users u
             LEFT JOIN profiles p ON u.uid = p.user_uid
             WHERE u.uid = $1
             LIMIT 1`,
            [uid]
          );
          return formatProfileRow(linked.rows[0]);
        }
      }

      const userRes = await client.query(
        `INSERT INTO users (uid, email, password_hash, role)
         VALUES ($1, $2, '', $3)
         ON CONFLICT (uid) DO UPDATE SET updated_at = CURRENT_TIMESTAMP
         RETURNING uid, email, role, created_at, updated_at`,
        [uid, normalizedEmail, safeRole]
      );

      const profileRes = await client.query(
        `INSERT INTO profiles (user_uid, name, college_email, photo_url)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_uid) DO UPDATE SET updated_at = CURRENT_TIMESTAMP
         RETURNING user_uid as uid, name, college_email as "collegeEmail", usn, branch, year, membership_id as "membershipId",
                   subsection, valid_through as "validThrough", bio, photo_url as "photoURL", skills, socials, achievements`,
        [uid, safeName, normalizedEmail, photoURL || '']
      );

      if (normalizedEmail) {
        await client.query(
          `UPDATE event_registrations SET user_uid = $1 WHERE lower(email) = lower($2) AND user_uid IS NULL`,
          [uid, normalizedEmail]
        );
      }

      return formatProfileRow({
        ...userRes.rows[0],
        ...profileRes.rows[0],
      });
    });
  } catch (err) {
    throw sanitizePgError(err, 'Failed to synchronize user account.');
  }
}

export async function findPostgresUserByUid(uid) {
  try {
    const query = `
      SELECT u.uid, u.email, u.role, u.created_at, u.updated_at,
             p.name, p.college_email as "collegeEmail", p.usn, p.branch, p.year, p.membership_id as "membershipId",
             p.subsection, p.valid_through as "validThrough",
             p.bio, p.photo_url as "photoURL", p.skills, p.socials, p.achievements
      FROM users u
      LEFT JOIN profiles p ON u.uid = p.user_uid
      WHERE u.uid = $1
      LIMIT 1;
    `;
    const res = await activePool().query(query, [uid]);
    return formatProfileRow(res.rows[0] || null);
  } catch (err) {
    throw sanitizePgError(err, 'Failed to load user profile.');
  }
}

export async function updatePostgresUserProfile(uid, updateFields = {}) {
  try {
    return await withTransaction(async (client) => {
      const existing = await client.query('SELECT user_uid FROM profiles WHERE user_uid = $1 FOR UPDATE', [uid]);
      if (existing.rows.length === 0) {
        const err = new Error('Profile record not found.');
        err.status = 404;
        err.expose = true;
        throw err;
      }

      const setClauses = [];
      const values = [uid];
      let idx = 2;

      const normalizedFields = { ...updateFields };
      if (normalizedFields.socialLinks !== undefined && normalizedFields.socials === undefined) {
        normalizedFields.socials = normalizedFields.socialLinks;
      }

      const allowed = {
        name: 'name',
        collegeEmail: 'college_email',
        branch: 'branch',
        year: 'year',
        usn: 'usn',
        membershipId: 'membership_id',
        subsection: 'subsection',
        validThrough: 'valid_through',
        bio: 'bio',
        photoURL: 'photo_url',
        skills: 'skills',
        socials: 'socials',
        achievements: 'achievements',
      };

      for (const [key, col] of Object.entries(allowed)) {
        if (normalizedFields[key] !== undefined) {
          let val = normalizedFields[key];
          if (key === 'name') {
            val = String(val || '').trim();
            if (!val) {
              const err = new Error('Name cannot be empty.');
              err.status = 400;
              err.expose = true;
              throw err;
            }
          } else if (key === 'usn') {
            const cleanUsn = String(val || '').trim().toUpperCase();
            val = cleanUsn || null;
          } else if (key === 'collegeEmail') {
            val = String(val || '').trim().toLowerCase();
          } else if (key === 'skills' || key === 'achievements') {
            if (!Array.isArray(val)) {
              const err = new Error(`${key} must be an array.`);
              err.status = 400;
              err.expose = true;
              throw err;
            }
            val = JSON.stringify(val);
          } else if (key === 'socials') {
            if (typeof val !== 'object' || val === null || Array.isArray(val)) {
              const err = new Error('socials must be an object.');
              err.status = 400;
              err.expose = true;
              throw err;
            }
            val = JSON.stringify(val);
          } else if (typeof val === 'object' && val !== null) {
            val = JSON.stringify(val);
          } else if (typeof val === 'string') {
            val = val.trim();
          }
          setClauses.push(`${col} = $${idx}`);
          values.push(val);
          idx++;
        }
      }

      setClauses.push(`updated_at = CURRENT_TIMESTAMP`);

      const updateQuery = `
        UPDATE profiles
        SET ${setClauses.join(', ')}
        WHERE user_uid = $1
        RETURNING user_uid as uid, name, college_email as "collegeEmail", usn, branch, year, membership_id as "membershipId",
                  subsection, valid_through as "validThrough", bio, photo_url as "photoURL", skills, socials, achievements, updated_at;
      `;

      const res = await client.query(updateQuery, values);
      return formatProfileRow(res.rows[0]);
    });
  } catch (err) {
    if (err.code === '23505') {
      const conflictErr = new Error('An account with this college USN already exists.');
      conflictErr.status = 409;
      conflictErr.expose = true;
      throw conflictErr;
    }
    throw sanitizePgError(err, 'Failed to update profile.');
  }
}

export async function updatePostgresUserRole(uid, role) {
  try {
    const res = await activePool().query(
      `UPDATE users SET role = $2, updated_at = CURRENT_TIMESTAMP
       WHERE uid = $1
       RETURNING uid, email, role, updated_at`,
      [uid, role]
    );
    if (!res.rows[0]) return null;
    return {
      ...res.rows[0],
      role: normalizeRole(res.rows[0].role) || 'student',
    };
  } catch (err) {
    throw sanitizePgError(err, 'Failed to update user role.');
  }
}

export async function listPostgresUsers({ page = 1, limit = 20, search = '' } = {}) {
  try {
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (safePage - 1) * safeLimit;
    const p = activePool();

    let dataWhere = '';
    let countWhere = '';
    const params = [safeLimit, offset];
    const countParams = [];

    if (search) {
      const escaped = `%${escapeLikePattern(search.toLowerCase().trim())}%`;
      dataWhere = "WHERE lower(u.email) LIKE $3 ESCAPE '\\' OR lower(p.name) LIKE $3 ESCAPE '\\' OR upper(p.usn) LIKE upper($3) ESCAPE '\\'";
      countWhere = "WHERE lower(u.email) LIKE $1 ESCAPE '\\' OR lower(p.name) LIKE $1 ESCAPE '\\' OR upper(p.usn) LIKE upper($1) ESCAPE '\\'";
      params.push(escaped);
      countParams.push(escaped);
    }

    const dataQuery = `
      SELECT u.uid, u.email, u.role, p.name, p.usn, p.branch, p.year, p.membership_id as "membershipId", u.created_at
      FROM users u
      LEFT JOIN profiles p ON u.uid = p.user_uid
      ${dataWhere}
      ORDER BY u.created_at DESC
      LIMIT $1 OFFSET $2;
    `;

    const countQuery = `
      SELECT COUNT(*) as total
      FROM users u
      LEFT JOIN profiles p ON u.uid = p.user_uid
      ${countWhere};
    `;

    const [dataRes, countRes] = await Promise.all([
      p.query(dataQuery, params),
      p.query(countQuery, countParams),
    ]);

    const total = parseInt(countRes.rows[0].total, 10);

    return {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.ceil(total / safeLimit),
      data: dataRes.rows.map((u) => ({
        ...u,
        role: normalizeRole(u.role) || 'student',
      })),
    };
  } catch (err) {
    throw sanitizePgError(err, 'Failed to list users.');
  }
}

// ─── Atomic Event Registrations & Collision-Free Tickets ─────────────

function formatTicketId(categoryCode, seqVal) {
  const cat = String(categoryCode || 'EVT')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 3) || 'EVT';
  const seqEncoded = Number(seqVal).toString(36).toUpperCase().padStart(4, '0');
  const entropy = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `IEEE-${cat}-${seqEncoded}-${entropy}`;
}

export async function createPostgresEventRegistration(reg) {
  try {
    return await withTransaction(async (client) => {
      // Lock any conflicting existing registration rows for this event + identity
      const dupCheck = await client.query(
        `SELECT ticket_id
         FROM event_registrations
         WHERE lower(event_id) = lower($1)
           AND (
             upper(usn) = upper($2)
             OR lower(email) = lower($3)
             OR ($4::text IS NOT NULL AND user_uid = $4)
           )
         LIMIT 1
         FOR UPDATE`,
        [reg.eventId, reg.usn, reg.email.toLowerCase(), reg.userUid || null]
      );

      if (dupCheck.rows.length > 0) {
        const conflict = new Error('You have already registered for this event with this account, USN, or email.');
        conflict.status = 409;
        conflict.expose = true;
        throw conflict;
      }

      const maxAttempts = 3;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        let ticketId = reg.ticketId;
        if (!ticketId || attempt > 1) {
          const seqRes = await client.query(`SELECT nextval('event_ticket_seq') AS seq`);
          const seqVal = seqRes.rows[0]?.seq ?? Date.now();
          ticketId = formatTicketId(reg.categoryCode || reg.eventCategory, seqVal);
        }

        await client.query('SAVEPOINT reg_insert');
        try {
          const res = await client.query(
            `INSERT INTO event_registrations
              (ticket_id, user_uid, event_id, event_title, event_date, event_venue, name, usn, year, branch, email, phone, is_ieee_member, membership_id, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
             RETURNING ticket_id as "ticketId", user_uid as "userUid", event_id as "eventId", event_title as "eventTitle", event_date as "eventDate",
                       event_venue as "eventVenue", name, usn, year, branch, email, phone,
                       is_ieee_member as "isIeeeMember", membership_id as "membershipId", status, registered_at as "registeredAt"`,
            [
              ticketId,
              reg.userUid || null,
              reg.eventId,
              reg.eventTitle,
              reg.eventDate,
              reg.eventVenue,
              reg.name,
              reg.usn,
              reg.year,
              reg.branch,
              reg.email.toLowerCase(),
              reg.phone || '',
              Boolean(reg.isIeeeMember),
              reg.membershipId || '',
              reg.status || 'CONFIRMED',
            ]
          );
          await client.query('RELEASE SAVEPOINT reg_insert');
          return res.rows[0];
        } catch (insertErr) {
          await client.query('ROLLBACK TO SAVEPOINT reg_insert');
          const constraint = String(insertErr.constraint || insertErr.detail || '').toLowerCase();
          if (insertErr.code === '23505' && constraint.includes('ticket_id') && attempt < maxAttempts) {
            continue;
          }
          if (insertErr.code === '23505') {
            const conflictErr = new Error('You have already registered for this event with this USN or email.');
            conflictErr.status = 409;
            conflictErr.expose = true;
            throw conflictErr;
          }
          throw insertErr;
        }
      }

      const fallbackErr = new Error('Unable to generate a unique ticket ID. Please retry.');
      fallbackErr.status = 500;
      throw fallbackErr;
    });
  } catch (err) {
    throw sanitizePgError(err, 'Failed to process event registration.');
  }
}

export async function getPostgresEventRegistrations({ eventId, usn, email, userUid, ownerEmail, ownerUsn, page = 1, limit = 100 } = {}) {
  try {
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 100));
    const offset = (safePage - 1) * safeLimit;

    const conditions = [];
    const params = [];
    if (eventId) {
      params.push(eventId);
      conditions.push(`lower(event_id) = lower($${params.length})`);
    }
    if (usn) {
      params.push(usn);
      conditions.push(`upper(usn) = upper($${params.length})`);
    }
    if (email) {
      params.push(email);
      conditions.push(`lower(email) = lower($${params.length})`);
    }
    if (userUid || ownerEmail || ownerUsn) {
      const ownerClauses = [];
      if (userUid) {
        params.push(userUid);
        ownerClauses.push(`user_uid = $${params.length}`);
      }
      if (ownerEmail) {
        params.push(ownerEmail);
        ownerClauses.push(`lower(email) = lower($${params.length})`);
      }
      if (ownerUsn) {
        params.push(ownerUsn);
        ownerClauses.push(`upper(usn) = upper($${params.length})`);
      }
      conditions.push(`(${ownerClauses.join(' OR ')})`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(safeLimit, offset);

    const res = await activePool().query(
      `SELECT ticket_id as "ticketId", user_uid as "userUid", event_id as "eventId", event_title as "eventTitle", event_date as "eventDate",
              event_venue as "eventVenue", name, usn, year, branch, email, phone,
              is_ieee_member as "isIeeeMember", membership_id as "membershipId", status, registered_at as "registeredAt"
       FROM event_registrations
       ${where}
       ORDER BY registered_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    return res.rows;
  } catch (err) {
    throw sanitizePgError(err, 'Failed to query event registrations.');
  }
}

export async function updatePostgresEventRegistrationStatus(ticketId, status) {
  try {
    const res = await activePool().query(
      `UPDATE event_registrations SET status = $2
       WHERE ticket_id = $1
       RETURNING ticket_id as "ticketId", user_uid as "userUid", event_id as "eventId", event_title as "eventTitle",
                 name, usn, email, status, registered_at as "registeredAt"`,
      [ticketId, status]
    );
    return res.rows[0] || null;
  } catch (err) {
    throw sanitizePgError(err, 'Failed to update registration status.');
  }
}

export async function findPostgresRegistrationByTicketId(ticketId) {
  try {
    const res = await activePool().query(
      `SELECT ticket_id as "ticketId", user_uid as "userUid", event_id as "eventId", event_title as "eventTitle",
              event_date as "eventDate", event_venue as "eventVenue", name, usn, year, branch, email, phone,
              is_ieee_member as "isIeeeMember", membership_id as "membershipId", status, registered_at as "registeredAt"
       FROM event_registrations
       WHERE upper(ticket_id) = upper($1)
       LIMIT 1`,
      [ticketId]
    );
    return res.rows[0] || null;
  } catch (err) {
    throw sanitizePgError(err, 'Failed to look up registration ticket.');
  }
}

export async function pingPostgres(timeoutMs = config.db.connectTimeoutMs) {
  const p = activePool();
  let timerId = null;
  let timedOut = false;

  const connectPromise = p.connect().then((client) => {
    if (timedOut) {
      client.release();
      return null;
    }
    return client;
  });

  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      timedOut = true;
      reject(new Error('PostgreSQL connection timeout'));
    }, timeoutMs);
  });

  let client;
  try {
    client = await Promise.race([connectPromise, timeoutPromise]);
    if (!client) {
      throw new Error('PostgreSQL connection timeout');
    }
    await client.query('SELECT 1');
    return true;
  } finally {
    if (timerId) clearTimeout(timerId);
    if (client) client.release();
  }
}

export async function closePostgresPool() {
  const p = activePool();
  if (p && typeof p.end === 'function') {
    await p.end();
  }
}

export function getPostgresPoolMetrics() {
  const p = activePool();
  return {
    totalCount: p.totalCount ?? 0,
    idleCount: p.idleCount ?? 0,
    waitingCount: p.waitingCount ?? 0,
    maxConfigured: poolSize,
  };
}
