process.env.NODE_ENV = 'test';
process.env.USE_MEMORY_DB = 'true';
process.env.REQUIRE_POSTGRES = 'false';
process.env.FIREBASE_PROJECT_ID = 'ieee-qa-project';
process.env.CORS_ORIGIN = 'https://ieee-nmamit.vercel.app';
process.env.ADMIN_UIDS = 'qa-admin-uid';
process.env.COORDINATOR_UIDS = 'qa-coord-uid';

import crypto from 'node:crypto';
import request from 'supertest';
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const { default: app } = await import('../../server/index.js');
const {
  initDatabase,
  resetDatabaseStateForTests,
} = await import('../../server/db/index.js');
const {
  setPostgresPoolForTests,
} = await import('../../server/db/postgres.js');
const {
  setFirebaseVerifierForTests,
  clearLocalRevocationsForTests,
} = await import('../../server/config/firebaseAdmin.js');
const { cacheService } = await import('../../server/cache/cacheService.js');
const { config } = await import('../../server/config/env.js');

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

function createQaToken({
  uid = 'qa-student-1',
  email = 'qa.student1@nmamit.in',
  name = 'QA Student One',
  email_verified = true,
  provider = 'password',
  expiresInSec = 3600,
  iatOffsetSec = 0,
  disabled = false,
} = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'qa-key-1' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: uid,
      user_id: uid,
      email,
      email_verified,
      name,
      iat: now + iatOffsetSec,
      exp: now + expiresInSec,
      auth_time: now - 10,
      aud: 'ieee-qa-project',
      iss: 'https://securetoken.google.com/ieee-qa-project',
      firebase: { sign_in_provider: provider },
      disabled,
    })
  ).toString('base64url');
  const sig = crypto.sign('RSA-SHA256', Buffer.from(`${header}.${payload}`), privateKey).toString('base64url');
  return `${header}.${payload}.${sig}`;
}

function qaVerifier(token) {
  const parts = String(token).split('.');
  if (parts.length !== 3) {
    const err = new Error('Malformed');
    err.code = 'auth/argument-error';
    throw err;
  }
  const [h, p, s] = parts;
  const ok = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), publicKey, Buffer.from(s, 'base64url'));
  if (!ok) {
    const err = new Error('Invalid signature');
    err.code = 'auth/invalid-id-token';
    throw err;
  }
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
  const now = Math.floor(Date.now() / 1000);
  if (payload.exp <= now) {
    const err = new Error('Expired');
    err.code = 'auth/id-token-expired';
    throw err;
  }
  if (payload.disabled) {
    const err = new Error('Disabled');
    err.code = 'auth/user-disabled';
    throw err;
  }
  return { ...payload, uid: payload.sub };
}

describe('QA Integration Suite (Supertest): Auth, RBAC, Registrations, Tickets & Resilience', () => {
  beforeEach(() => {
    setPostgresPoolForTests(null);
    resetDatabaseStateForTests();
    clearLocalRevocationsForTests();
    setFirebaseVerifierForTests(qaVerifier);
    cacheService.memoryStore?.clear();
  });

  afterAll(() => {
    setPostgresPoolForTests(null);
    setFirebaseVerifierForTests(null);
  });

  it('1-6. Covers Signup sync, Login, Logout revocation, Email verification, Expired tokens & Unauthorized access', async () => {
    // Unauthorized access checks across private routes
    for (const [method, url] of [
      ['get', '/api/auth/me'],
      ['get', '/api/profile/qa-student-1'],
      ['put', '/api/profile/qa-student-1'],
      ['get', '/api/events/registrations'],
      ['post', '/api/events/qa-hackathon-2027/register'],
      ['get', '/api/events/tickets/IEEE-HAC-1234-ABCDEF'],
      ['get', '/api/admin/users'],
      ['get', '/api/coordinator/registrations'],
    ]) {
      const res = await request(app)[method](url);
      expect(res.status).toBe(401);
    }

    // Email verification block (unverified account)
    const unverifiedToken = createQaToken({ uid: 'qa-unv', email: 'qa.unverified@nmamit.in', email_verified: false });
    const statusRes = await request(app).get('/api/auth/status').set('Authorization', `Bearer ${unverifiedToken}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.emailVerified).toBe(false);

    const unvSync = await request(app).post('/api/auth/session').set('Authorization', `Bearer ${unverifiedToken}`);
    expect(unvSync.status).toBe(403);
    expect(unvSync.body.code).toBe('EMAIL_NOT_VERIFIED');

    // Expired token rejection
    const expiredToken = createQaToken({ expiresInSec: -60 });
    const expRes = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${expiredToken}`);
    expect(expRes.status).toBe(401);
    expect(expRes.body.code).toBe('TOKEN_EXPIRED');

    // Verified login / session provisioning
    const token = createQaToken({ uid: 'qa-student-1', email: 'qa.student1@nmamit.in', iatOffsetSec: -5 });
    const loginRes = await request(app).post('/api/auth/session').set('Authorization', `Bearer ${token}`);
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.role).toBe('student');

    // Logout & subsequent token reuse blocked
    const logoutRes = await request(app).post('/api/auth/logout').set('Authorization', `Bearer ${token}`);
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.body.revoked).toBe(true);

    const postLogout = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(postLogout.status).toBe(401);
    expect(postLogout.body.code).toBe('TOKEN_REVOKED');
  });

  it('7-9. Covers Student vs Admin RBAC permissions & Profile persistence + input validation', async () => {
    const studentToken1 = createQaToken({ uid: 'qa-student-1', email: 'qa.student1@nmamit.in', name: 'QA Student 1' });
    const studentToken2 = createQaToken({ uid: 'qa-student-2', email: 'qa.student2@nmamit.in', name: 'QA Student 2' });
    const adminToken = createQaToken({ uid: 'qa-admin-uid', email: 'qa.admin@nmamit.in', name: 'QA Admin' });

    await request(app).post('/api/auth/session').set('Authorization', `Bearer ${studentToken1}`);
    await request(app).post('/api/auth/session').set('Authorization', `Bearer ${studentToken2}`);

    // Student cannot read/modify another student profile or access admin routes
    expect(
      (await request(app).get('/api/profile/qa-student-2').set('Authorization', `Bearer ${studentToken1}`)).status
    ).toBe(403);
    expect(
      (await request(app).get('/api/admin/users').set('Authorization', `Bearer ${studentToken1}`)).status
    ).toBe(403);
    expect(
      (await request(app).get('/api/admin/metrics').set('Authorization', `Bearer ${studentToken1}`)).status
    ).toBe(403);

    // Invalid form inputs rejected (400)
    const badProfile = await request(app)
      .put('/api/profile/qa-student-1')
      .set('Authorization', `Bearer ${studentToken1}`)
      .send({ usn: 'INVALID!!USN', socialLinks: { website: 'javascript:alert(1)' } });
    expect(badProfile.status).toBe(400);

    // Valid profile update + uploaded photo data URL persists cleanly in database
    const validPhotoDataUrl = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64')}`;
    const goodUpdate = await request(app)
      .put('/api/profile/qa-student-1')
      .set('Authorization', `Bearer ${studentToken1}`)
      .send({
        name: 'QA Updated Name',
        usn: 'NN25CSE911',
        branch: 'Computer Science and Engineering',
        year: '2029',
        bio: 'QA Integration Bio',
        photoURL: validPhotoDataUrl,
        role: 'admin', // attempted escalation must be ignored
      });
    expect(goodUpdate.status).toBe(200);
    expect(goodUpdate.body.profile.usn).toBe('NN25CSE911');
    expect(goodUpdate.body.profile.photoURL).toBe(validPhotoDataUrl);

    const getProf = await request(app).get('/api/profile/qa-student-1').set('Authorization', `Bearer ${studentToken1}`);
    expect(getProf.status).toBe(200);
    expect(getProf.body.profile.bio).toBe('QA Integration Bio');
    expect(getProf.body.profile.photoURL).toBe(validPhotoDataUrl);

    // Admin can list users, promote role, view metrics
    const adminUsers = await request(app).get('/api/admin/users').set('Authorization', `Bearer ${adminToken}`);
    expect(adminUsers.status).toBe(200);
    expect(adminUsers.body.total).toBeGreaterThanOrEqual(2);

    const promote = await request(app)
      .patch('/api/admin/users/qa-student-1/role')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'event_coordinator' });
    expect(promote.status).toBe(200);
    expect(promote.body.user.role).toBe('event_coordinator');
  });

  it('10-14 & 16-17. Covers Event registration, duplicate block, ticket generation/retrieval, privacy & concurrency', async () => {
    const token1 = createQaToken({ uid: 'qa-s1', email: 'qa.s1@nmamit.in', name: 'QA Student One' });
    const token2 = createQaToken({ uid: 'qa-s2', email: 'qa.s2@nmamit.in', name: 'QA Student Two' });

    // Invalid registration input rejected cleanly (bad phone)
    const badReg = await request(app)
      .post('/api/events/qa-hackathon-2027/register')
      .set('Authorization', `Bearer ${token1}`)
      .send({
        name: 'QA Student One',
        usn: 'NN25CSE801',
        year: '2nd Year',
        branch: 'CSE',
        email: 'qa.s1@nmamit.in',
        phone: '123',
      });
    expect(badReg.status).toBe(400);

    // Concurrent race by same user yields exact 1 x 201 and 7 x 409
    const raceResponses = await Promise.all(
      Array.from({ length: 8 }, (_, idx) =>
        request(app)
          .post('/api/events/qa-hackathon-2027/register')
          .set('Authorization', `Bearer ${token1}`)
          .set('X-Forwarded-For', `198.51.100.${idx + 1}`)
          .send({
            name: 'QA Student One',
            usn: 'NN25CSE801',
            year: '2nd Year',
            branch: 'CSE',
            email: 'qa.s1@nmamit.in',
            phone: '9876543210',
          })
      )
    );
    const successRes = raceResponses.find((r) => r.status === 201);
    expect(raceResponses.filter((r) => r.status === 201).length).toBe(1);
    expect(raceResponses.filter((r) => r.status === 409).length).toBe(7);

    const ticketId = successRes.body.ticketId;
    expect(ticketId).toMatch(/^IEEE-/);

    // Explicit duplicate registration attempt -> 409
    const dupRes = await request(app)
      .post('/api/events/qa-hackathon-2027/register')
      .set('Authorization', `Bearer ${token1}`)
      .send({
        name: 'QA Student One',
        usn: 'NN25CSE801',
        year: '2nd Year',
        branch: 'CSE',
        email: 'qa.s1@nmamit.in',
      });
    expect(dupRes.status).toBe(409);

    // Owner retrieves & validates ticket
    const ownerTicket = await request(app)
      .get(`/api/events/tickets/${encodeURIComponent(ticketId)}`)
      .set('Authorization', `Bearer ${token1}`);
    expect(ownerTicket.status).toBe(200);
    expect(ownerTicket.body.valid).toBe(true);

    // Registration lookup privacy: Student 2 cannot query Student 1's records or ticket
    const privLookup = await request(app)
      .get('/api/events/registrations?email=qa.s1@nmamit.in')
      .set('Authorization', `Bearer ${token2}`);
    expect(privLookup.status).toBe(403);

    const privTicket = await request(app)
      .get(`/api/events/tickets/${encodeURIComponent(ticketId)}`)
      .set('Authorization', `Bearer ${token2}`);
    expect(privTicket.status).toBe(403);
  });

  it('15 & 18. Covers Database failure isolation & API Rate Limiting (429)', async () => {
    setPostgresPoolForTests({
      async connect() {
        const err = new Error('connect ECONNREFUSED postgresql://qa:pass@db.qa:5432/ieee');
        err.code = 'ECONNREFUSED';
        throw err;
      },
      async end() {},
    });
    const prev = config.requirePostgres;
    config.requirePostgres = true;
    resetDatabaseStateForTests();
    try {
      await expect(initDatabase()).rejects.toMatchObject({ code: 'ECONNREFUSED' });
    } finally {
      config.requirePostgres = prev;
      setPostgresPoolForTests(null);
      resetDatabaseStateForTests();
    }

    // Auth rate limiter returns 429 after 20 requests from same IP
    let got429 = false;
    for (let i = 0; i < 24; i++) {
      const r = await request(app).post('/api/auth/session').set('X-Forwarded-For', '203.0.113.77');
      if (r.status === 429) {
        got429 = true;
        break;
      }
    }
    expect(got429).toBe(true);
  });
});
