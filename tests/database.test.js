process.env.NODE_ENV = 'test';
process.env.USE_MEMORY_DB = 'true';
process.env.REQUIRE_POSTGRES = 'false';
process.env.FIREBASE_PROJECT_ID = 'ieee-test-project';
process.env.CORS_ORIGIN = 'https://ieee.nmamit.in';

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { PassThrough, Writable } from 'node:stream';

const { default: app, startServer } = await import('../server/index.js');
const {
  dbPool,
  createEventRegistration,
  initDatabase,
  resetDatabaseStateForTests,
} = await import('../server/db/index.js');
const {
  withTransaction,
  sanitizePgError,
  setPostgresPoolForTests,
  createPostgresEventRegistration,
} = await import('../server/db/postgres.js');
const {
  MIGRATIONS,
  applyPostgresMigrations,
  getMigrationStatus,
  rollbackLastMigration,
} = await import('../server/db/migrations.js');
const { setFirebaseVerifierForTests } = await import('../server/config/firebaseAdmin.js');
const { errorHandler } = await import('../server/middleware/errorHandler.js');
const { config } = await import('../server/config/env.js');

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

function createToken({ uid, email, name }) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'db-test' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: uid,
      user_id: uid,
      email,
      email_verified: true,
      name,
      iat: now - 5,
      exp: now + 3600,
      auth_time: now - 10,
      aud: 'ieee-test-project',
      iss: 'https://securetoken.google.com/ieee-test-project',
      firebase: { sign_in_provider: 'google.com' },
    })
  ).toString('base64url');
  const sig = crypto.sign('RSA-SHA256', Buffer.from(`${header}.${payload}`), privateKey).toString('base64url');
  return `${header}.${payload}.${sig}`;
}

function offlineVerifier(token) {
  const [h, p, s] = String(token).split('.');
  const ok = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), publicKey, Buffer.from(s, 'base64url'));
  if (!ok) throw new Error('Bad sig');
  const decoded = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
  return { ...decoded, uid: decoded.sub };
}

function inject(reqPath, { method = 'GET', headers = {}, body = null, remoteAddress = '10.20.0.1' } = {}) {
  return new Promise((resolve, reject) => {
    const reqSock = new PassThrough();
    reqSock.remoteAddress = remoteAddress;
    const resSock = new Writable({ write(_c, _e, cb) { cb(); } });
    const req = new http.IncomingMessage(reqSock);
    req.method = method.toUpperCase();
    req.url = reqPath;
    req.headers = {
      host: 'ieee.nmamit.in',
      ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])),
    };
    const bodyBuf = body ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    if (bodyBuf) {
      req.headers['content-length'] = String(bodyBuf.length);
      req.headers['content-type'] = 'application/json';
    }
    const res = new http.ServerResponse(req);
    res.assignSocket(resSock);
    const chunks = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);
    res.write = (c, e, cb) => {
      if (c) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c, typeof e === 'string' ? e : undefined));
      return origWrite(c, e, cb);
    };
    res.end = (c, e, cb) => {
      if (c && typeof c !== 'function') chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c, typeof e === 'string' ? e : undefined));
      return origEnd(c, e, cb);
    };
    res.on('finish', () => {
      reqSock.destroy();
      resSock.destroy();
      const raw = Buffer.concat(chunks).toString('utf8');
      resolve({ status: res.statusCode, json: async () => JSON.parse(raw) });
    });
    res.on('error', reject);
    app(req, res);
    if (bodyBuf) req.push(bodyBuf);
    req.push(null);
  });
}

test.beforeEach(() => {
  setPostgresPoolForTests(null);
  resetDatabaseStateForTests();
  setFirebaseVerifierForTests(offlineVerifier);
});

test.after(() => {
  setPostgresPoolForTests(null);
  setFirebaseVerifierForTests(null);
});

test('DB Test 1: Concurrent event registrations generate strictly unique tickets and block duplicate races', async () => {
  // A. 25 distinct students registering concurrently for the same event
  const concurrentDistinct = Array.from({ length: 25 }, (_, i) =>
    createEventRegistration({
      userUid: `conc-uid-${i}`,
      eventId: 'techtide-2027',
      eventTitle: 'TechTide 2027',
      eventDate: '2027-03-15',
      eventVenue: 'Auditorium',
      categoryCode: 'HAC',
      name: `Student ${i}`,
      usn: `NN25CS${String(100 + i)}`,
      year: '2nd Year',
      branch: 'CSE',
      email: `nn25cs${100 + i}@nmamit.in`,
    })
  );

  const distinctResults = await Promise.all(concurrentDistinct);
  assert.equal(distinctResults.length, 25);
  const ticketSet = new Set(distinctResults.map((r) => r.ticketId));
  assert.equal(ticketSet.size, 25, 'Every concurrent registration must get a unique ticket ID');

  // B. 10 concurrent race requests from the exact same student via Express HTTP endpoint
  const raceToken = createToken({ uid: 'race-uid-1', email: 'nn25cse777@nmamit.in', name: 'Race Student' });
  const raceReqs = Array.from({ length: 10 }, (_, idx) =>
    inject('/api/events/qa-hackathon-2027/register', {
      method: 'POST',
      remoteAddress: `10.99.0.${idx + 1}`,
      headers: { Authorization: `Bearer ${raceToken}` },
      body: {
        name: 'Race Student',
        usn: 'NN25CSE777',
        year: '2nd Year',
        branch: 'CSE',
        email: 'nn25cse777@nmamit.in',
        phone: '9876543210',
      },
    })
  );

  const raceResponses = await Promise.all(raceReqs);
  const createdCount = raceResponses.filter((r) => r.status === 201).length;
  const conflictCount = raceResponses.filter((r) => r.status === 409).length;
  assert.equal(createdCount, 1, 'Exactly one concurrent race request should create a registration');
  assert.equal(conflictCount, 9, 'All other duplicate race requests must fail with 409 Conflict');
});

test('DB Test 2: Duplicate registration enforcement across USN, email, and userUid', async () => {
  await createEventRegistration({
    userUid: 'uid-dup-1',
    eventId: 'techtide-2027',
    eventTitle: 'TechTide 2027',
    categoryCode: 'EVT',
    name: 'Alice',
    usn: 'NN25CSE050',
    year: '2nd Year',
    branch: 'CSE',
    email: 'nn25cse050@nmamit.in',
  });

  // Same USN, different email & UID -> 409
  await assert.rejects(
    () =>
      createEventRegistration({
        userUid: 'uid-dup-2',
        eventId: 'techtide-2027',
        eventTitle: 'TechTide 2027',
        name: 'Bob',
        usn: 'NN25CSE050',
        year: '2nd Year',
        branch: 'CSE',
        email: 'nn25cse051@nmamit.in',
      }),
    (err) => err.status === 409
  );

  // Same email, different USN & UID -> 409
  await assert.rejects(
    () =>
      createEventRegistration({
        userUid: 'uid-dup-3',
        eventId: 'techtide-2027',
        eventTitle: 'TechTide 2027',
        name: 'Charlie',
        usn: 'NN25CSE052',
        year: '2nd Year',
        branch: 'CSE',
        email: 'nn25cse050@nmamit.in',
      }),
    (err) => err.status === 409
  );

  // Same userUid, different USN & email -> 409
  await assert.rejects(
    () =>
      createEventRegistration({
        userUid: 'uid-dup-1',
        eventId: 'techtide-2027',
        eventTitle: 'TechTide 2027',
        name: 'Alice Alias',
        usn: 'NN25CSE053',
        year: '2nd Year',
        branch: 'CSE',
        email: 'alias53@nmamit.in',
      }),
    (err) => err.status === 409
  );
});

test('DB Test 3: PostgreSQL transaction rollback, broken socket cleanup, and ticket-ID collision retry', async () => {
  const eventsLog = [];
  let releaseDirtyFlags = [];

  // 1. Rollback on query failure + dirty=true when ROLLBACK itself fails
  setPostgresPoolForTests({
    async connect() {
      return {
        async query(sql) {
          eventsLog.push(sql.trim().split(/\s+/)[0]);
          if (sql.includes('INSERT')) throw new Error('Simulated constraint violation');
          if (sql === 'ROLLBACK') throw new Error('Socket closed during rollback');
          return { rows: [] };
        },
        release(dirty) {
          releaseDirtyFlags.push(Boolean(dirty));
        },
      };
    },
  });

  await assert.rejects(
    () =>
      withTransaction(async (client) => {
        await client.query('INSERT INTO broken VALUES (1)');
      }),
    /Simulated constraint violation/
  );
  assert.deepEqual(eventsLog, ['BEGIN', 'INSERT', 'ROLLBACK']);
  assert.deepEqual(releaseDirtyFlags, [true]);

  // 2. Normal rollback on business error returns clean client (dirty = false)
  const cleanLog = [];
  releaseDirtyFlags = [];
  setPostgresPoolForTests({
    async connect() {
      return {
        async query(sql) {
          cleanLog.push(sql.trim());
          return { rows: [] };
        },
        release(dirty) {
          releaseDirtyFlags.push(Boolean(dirty));
        },
      };
    },
  });

  await assert.rejects(
    () =>
      withTransaction(async () => {
        const err = new Error('Duplicate registration');
        err.status = 409;
        throw err;
      }),
    (e) => e.status === 409
  );
  assert.deepEqual(cleanLog, ['BEGIN', 'ROLLBACK']);
  assert.deepEqual(releaseDirtyFlags, [false]);

  // 3. Simulated PostgreSQL atomic registration with ticket_id 23505 collision -> SAVEPOINT rollback -> automatic sequence retry
  let seq = 500;
  let insertAttempt = 0;
  const txOps = [];
  setPostgresPoolForTests({
    async connect() {
      return {
        async query(sql, params) {
          const s = sql.trim();
          txOps.push(s.split('\n')[0].trim());
          if (s.includes('FROM event_registrations') && s.includes('FOR UPDATE')) {
            return { rows: [] };
          }
          if (s.includes("nextval('event_ticket_seq')")) {
            seq += 1;
            return { rows: [{ seq }] };
          }
          if (s.startsWith('INSERT INTO event_registrations')) {
            insertAttempt += 1;
            if (insertAttempt === 1) {
              const dupTicketErr = new Error('duplicate key value violates unique constraint "event_registrations_ticket_id_key"');
              dupTicketErr.code = '23505';
              dupTicketErr.constraint = 'event_registrations_ticket_id_key';
              throw dupTicketErr;
            }
            return {
              rows: [
                {
                  ticketId: params[0],
                  userUid: params[1],
                  eventId: params[2],
                  name: params[6],
                  usn: params[7],
                  email: params[10],
                  status: 'CONFIRMED',
                },
              ],
            };
          }
          return { rows: [] };
        },
        release() {},
      };
    },
  });

  const reg = await createPostgresEventRegistration({
    userUid: 'pg-uid-1',
    eventId: 'techtide-2027',
    eventTitle: 'TechTide 2027',
    eventDate: '2027-03-15',
    eventVenue: 'Main Hall',
    categoryCode: 'HAC',
    name: 'Pg Student',
    usn: 'NN25CSE900',
    year: '2nd Year',
    branch: 'CSE',
    email: 'nn25cse900@nmamit.in',
  });

  assert.equal(insertAttempt, 2, 'Should retry ticket generation cleanly after SAVEPOINT rollback');
  assert.ok(reg.ticketId.startsWith('IEEE-HAC-'));
  assert.ok(txOps.some((op) => op.includes('ROLLBACK TO SAVEPOINT reg_insert')));
  assert.ok(txOps.includes('COMMIT'));
});

test('DB Test 4: Mandatory PostgreSQL startup failure, error sanitization & JSON fallback prevention', async () => {
  // Simulate unreachable PostgreSQL while REQUIRE_POSTGRES=true
  setPostgresPoolForTests({
    async connect() {
      const err = new Error('connect ECONNREFUSED postgresql://dbadmin:UltraSecret99@10.0.1.5:5432/ieee_prod');
      err.code = 'ECONNREFUSED';
      throw err;
    },
    async end() {},
  });

  const prevReqPg = config.requirePostgres;
  config.requirePostgres = true;
  resetDatabaseStateForTests();
  try {
    await assert.rejects(() => initDatabase(), (err) => err.code === 'ECONNREFUSED');
    await assert.rejects(() => startServer(0, { exitOnFailure: false }), (err) => err.code === 'ECONNREFUSED');
  } finally {
    config.requirePostgres = prevReqPg;
    setPostgresPoolForTests(null);
    resetDatabaseStateForTests();
  }

  // Error sanitization removes connection URLs, credentials, and raw SQL details
  const unavail = sanitizePgError({ code: 'ECONNREFUSED', message: 'connect postgresql://user:secret@host/db' });
  assert.equal(unavail.status, 503);
  assert.equal(unavail.message.includes('secret'), false);
  assert.equal(unavail.message.includes('host'), false);

  const timeout = sanitizePgError({ code: '57014', message: 'canceling statement due to statement timeout on SELECT * FROM users' });
  assert.equal(timeout.status, 504);
  assert.equal(timeout.message.includes('SELECT'), false);

  // errorHandler exposes safe sanitized DB unavailable error without raw URLs/credentials
  let httpStatus = 0;
  let jsonOut = null;
  errorHandler(
    unavail,
    { method: 'GET', originalUrl: '/api/profile/u1', user: { uid: 'u1' } },
    {
      headersSent: false,
      status(code) {
        httpStatus = code;
        return { json(body) { jsonOut = body; } };
      },
    },
    () => {}
  );
  assert.equal(httpStatus, 503);
  assert.equal(jsonOut.error, 'Database service is temporarily unavailable.');
});

test('DB Test 5: Versioned non-destructive migrations track versions idempotently and guard rollback', async () => {
  const applied = new Map();
  const executedSql = [];

  const simPool = {
    async connect() {
      return {
        async query(sql, params) {
          const s = sql.trim();
          executedSql.push(s);
          if (s.includes("SELECT to_regclass('public.schema_migrations')")) {
            return { rows: [{ tbl: 'schema_migrations' }] };
          }
          if (s.startsWith('SELECT version FROM schema_migrations ORDER BY version DESC')) {
            const keys = Array.from(applied.keys()).sort().reverse();
            return { rows: keys.length ? [{ version: keys[0] }] : [] };
          }
          if (s.startsWith('SELECT version FROM schema_migrations ORDER BY version ASC')) {
            return { rows: Array.from(applied.keys()).map((v) => ({ version: v })) };
          }
          if (s.startsWith('SELECT version, applied_at FROM schema_migrations')) {
            return { rows: Array.from(applied.entries()).map(([version, applied_at]) => ({ version, applied_at })) };
          }
          if (s.startsWith('INSERT INTO schema_migrations')) {
            applied.set(params[0], new Date().toISOString());
            return { rows: [] };
          }
          if (s.startsWith('DELETE FROM schema_migrations')) {
            applied.delete(params[0]);
            return { rows: [] };
          }
          return { rows: [] };
        },
        release() {},
      };
    },
  };

  // First run applies all migrations
  await applyPostgresMigrations(simPool);
  const status1 = await getMigrationStatus(simPool);
  assert.equal(status1.length, MIGRATIONS.length);
  assert.ok(status1.every((m) => m.applied === true));

  // Second run is a no-op for already applied versions (idempotent, zero destructive SQL)
  const countBefore = executedSql.length;
  await applyPostgresMigrations(simPool);
  const deltaSql = executedSql.slice(countBefore).join('\n');
  assert.equal(deltaSql.includes('CREATE TABLE IF NOT EXISTS users'), false);
  assert.equal(deltaSql.includes('DROP TABLE'), false);

  // Safe rollback does NOT drop user tables unless allowDestructive=true
  const rb = await rollbackLastMigration(simPool, { allowDestructive: false });
  assert.equal(rb.rolledBack, MIGRATIONS[MIGRATIONS.length - 1].version);
  const afterRb = executedSql.slice(-6).join('\n');
  assert.equal(afterRb.includes('DROP TABLE'), false);
});
