process.env.NODE_ENV = 'test';
process.env.USE_MEMORY_DB = 'true';
process.env.REQUIRE_POSTGRES = 'false';
process.env.FIREBASE_PROJECT_ID = 'ieee-test-project';
process.env.CORS_ORIGIN = 'https://ieee.nmamit.in';
process.env.ADMIN_UIDS = 'admin-uid-1';
process.env.COORDINATOR_UIDS = 'coord-uid-1';

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { PassThrough, Writable } from 'node:stream';

const { default: app } = await import('../server/index.js');
const { resetDatabaseStateForTests } = await import('../server/db/index.js');
const { cacheService } = await import('../server/cache/cacheService.js');
const {
  setFirebaseVerifierForTests,
  clearLocalRevocationsForTests,
} = await import('../server/config/firebaseAdmin.js');

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

function signToken({
  uid = 'student-int-1',
  email = 'nn25cse200@nmamit.in',
  name = 'Integration Student',
  email_verified = true,
  provider = 'google.com',
} = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'int-key' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: uid,
      user_id: uid,
      email,
      email_verified,
      name,
      iat: now - 5,
      exp: now + 3600,
      auth_time: now - 10,
      aud: 'ieee-test-project',
      iss: 'https://securetoken.google.com/ieee-test-project',
      firebase: { sign_in_provider: provider },
    })
  ).toString('base64url');
  const sig = crypto.sign('RSA-SHA256', Buffer.from(`${header}.${payload}`), privateKey).toString('base64url');
  return `${header}.${payload}.${sig}`;
}

function offlineVerifier(token) {
  const [h, p, s] = String(token).split('.');
  const ok = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), publicKey, Buffer.from(s, 'base64url'));
  if (!ok) {
    const err = new Error('Invalid token');
    err.code = 'auth/invalid-id-token';
    throw err;
  }
  const decoded = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
  return { ...decoded, uid: decoded.sub };
}

function requestApi(urlPath, { method = 'GET', headers = {}, body = null, remoteAddress = '10.30.0.1' } = {}) {
  return new Promise((resolve, reject) => {
    const reqSock = new PassThrough();
    reqSock.remoteAddress = remoteAddress;
    const resSock = new Writable({ write(_c, _e, cb) { cb(); } });
    const req = new http.IncomingMessage(reqSock);
    req.method = method.toUpperCase();
    req.url = urlPath;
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

test.beforeEach(async () => {
  resetDatabaseStateForTests();
  clearLocalRevocationsForTests();
  setFirebaseVerifierForTests(offlineVerifier);
  cacheService.memoryStore?.clear();
});

test.after(() => {
  setFirebaseVerifierForTests(null);
});

test('Integration 1: Public catalog, health, stats, and 404 contracts match frontend expectations', async () => {
  const health = await requestApi('/api/health');
  assert.equal(health.status, 200);
  assert.equal((await health.json()).status, 'healthy');

  const ready = await requestApi('/api/ready');
  assert.equal(ready.status, 200);
  assert.equal((await ready.json()).status, 'ready');

  const events = await requestApi('/api/events?limit=5&page=1');
  assert.equal(events.status, 200);
  const eventsJson = await events.json();
  assert.equal(eventsJson.success, true);
  assert.ok(Array.isArray(eventsJson.data));
  assert.ok(eventsJson.total >= eventsJson.data.length);

  const team = await requestApi('/api/team');
  assert.equal(team.status, 200);
  const teamJson = await team.json();
  assert.equal(teamJson.success, true);
  assert.ok(Array.isArray(teamJson.data));

  const statsRes = await requestApi('/api/stats');
  assert.equal(statsRes.status, 200);
  const statsJson = await statsRes.json();
  assert.equal(statsJson.success, true);
  assert.ok(typeof statsJson.data.totalEventsRecorded === 'number');

  const notFound = await requestApi('/api/does-not-exist');
  assert.equal(notFound.status, 404);
  assert.equal((await notFound.json()).success, false);
});

test('Integration 2: Profile update & retrieval persist across backend cache invalidation', async () => {
  const studentToken = signToken({ uid: 'int-prof-1', email: 'nn25cse201@nmamit.in', name: 'Kavya' });

  // Sync session first
  const sessionRes = await requestApi('/api/auth/session', {
    method: 'POST',
    headers: { Authorization: `Bearer ${studentToken}` },
  });
  assert.equal(sessionRes.status, 200);
  assert.equal((await sessionRes.json()).user.role, 'student');

  // Also verify /api/auth/sync alias works cleanly
  const syncRes = await requestApi('/api/auth/sync', {
    method: 'POST',
    headers: { Authorization: `Bearer ${studentToken}` },
  });
  assert.equal(syncRes.status, 200);

  // Update profile via PUT /api/profile/:uid
  const updatePayload = {
    name: 'Kavya Rao',
    usn: 'NN25CSE201',
    branch: 'Computer Science and Engineering (CSE)',
    year: '2029',
    membershipId: '98765432',
    bio: 'Robotics & IEEE Robotics Society lead',
    socialLinks: {
      linkedin: 'https://linkedin.com/in/kavyarao',
      github: 'https://github.com/kavyarao',
      instagram: '',
      website: 'https://kavyarao.dev',
    },
    achievements: [
      { id: 'ach-1', title: 'IEEE Hackathon Winner', description: 'Built autonomous rover', date: '2026' },
    ],
  };

  const putRes = await requestApi('/api/profile/int-prof-1', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${studentToken}` },
    body: updatePayload,
  });
  assert.equal(putRes.status, 200);
  const putJson = await putRes.json();
  assert.equal(putJson.success, true);
  assert.equal(putJson.profile.usn, 'NN25CSE201');
  assert.equal(putJson.profile.achievements.length, 1);

  // Read back via GET /api/profile/:uid (simulates page refresh)
  const getRes = await requestApi('/api/profile/int-prof-1', {
    headers: { Authorization: `Bearer ${studentToken}` },
  });
  assert.equal(getRes.status, 200);
  const getJson = await getRes.json();
  assert.equal(getJson.profile.name, 'Kavya Rao');
  assert.equal(getJson.profile.usn, 'NN25CSE201');
  assert.equal(getJson.profile.socialLinks.github, 'https://github.com/kavyarao');
  assert.equal(getJson.profile.achievements[0].title, 'IEEE Hackathon Winner');
});

test('Integration 3: Event registration persistence, ticket retrieval & validation lifecycle', async () => {
  const tokenOwner = signToken({ uid: 'int-reg-1', email: 'nn25cse301@nmamit.in', name: 'Rohan' });
  const tokenOther = signToken({ uid: 'int-reg-2', email: 'nn25cse302@nmamit.in', name: 'Sneha' });
  const coordToken = signToken({ uid: 'coord-uid-1', email: 'coord@nmamit.in', name: 'Coordinator' });

  // Astranova 2027 (Coming Soon) blocks premature direct API registration
  const comingSoonRes = await requestApi('/api/events/astranova-2027/register', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOwner}` },
    body: {
      name: 'Rohan Kini',
      usn: 'NN25CSE301',
      year: '2nd Year (Sophomore / BE)',
      branch: 'Computer Science and Engineering (CSE)',
      email: 'nn25cse301@nmamit.in',
      phone: '9876543210',
    },
  });
  assert.equal(comingSoonRes.status, 400);

  // Register student via POST /api/events/:eventId/register
  const createRes = await requestApi('/api/events/qa-hackathon-2027/register', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenOwner}` },
    body: {
      name: 'Rohan Kini',
      usn: 'NN25CSE301',
      year: '2nd Year (Sophomore / BE)',
      branch: 'Computer Science and Engineering (CSE)',
      email: 'nn25cse301@nmamit.in',
      phone: '9876543210',
      isIeeeMember: true,
      membershipId: '102728615',
    },
  });
  assert.equal(createRes.status, 201);
  const createJson = await createRes.json();
  assert.equal(createJson.success, true);
  assert.ok(createJson.ticketId);
  const ticketId = createJson.ticketId;

  // Retrieve via GET /api/events/registrations?eventId=qa-hackathon-2027 (survives page refresh)
  const listRes = await requestApi('/api/events/registrations?eventId=qa-hackathon-2027', {
    headers: { Authorization: `Bearer ${tokenOwner}` },
  });
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  assert.equal(listJson.count, 1);
  assert.equal(listJson.data[0].ticketId, ticketId);

  // Retrieve & validate specific ticket via GET /api/events/tickets/:ticketId
  const validateOwner = await requestApi(`/api/events/tickets/${encodeURIComponent(ticketId)}`, {
    headers: { Authorization: `Bearer ${tokenOwner}` },
  });
  assert.equal(validateOwner.status, 200);
  const valOwnerJson = await validateOwner.json();
  assert.equal(valOwnerJson.valid, true);
  assert.equal(valOwnerJson.status, 'CONFIRMED');
  assert.equal(valOwnerJson.registration.usn, 'NN25CSE301');

  // Another student cannot retrieve/validate owner's ticket -> 403
  const validateOther = await requestApi(`/api/events/tickets/${encodeURIComponent(ticketId)}`, {
    headers: { Authorization: `Bearer ${tokenOther}` },
  });
  assert.equal(validateOther.status, 403);

  // Event coordinator CAN validate & check-in or cancel ticket
  const coordValidate = await requestApi(`/api/events/tickets/${encodeURIComponent(ticketId)}`, {
    headers: { Authorization: `Bearer ${coordToken}` },
  });
  assert.equal(coordValidate.status, 200);

  const checkIn = await requestApi(`/api/coordinator/registrations/${encodeURIComponent(ticketId)}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: { status: 'CANCELLED' },
  });
  assert.equal(checkIn.status, 200);

  // Cancelled ticket now validates with valid: false
  const validateCancelled = await requestApi(`/api/events/tickets/${encodeURIComponent(ticketId)}`, {
    headers: { Authorization: `Bearer ${tokenOwner}` },
  });
  assert.equal(validateCancelled.status, 200);
  const valCancelledJson = await validateCancelled.json();
  assert.equal(valCancelledJson.valid, false);
  assert.equal(valCancelledJson.status, 'CANCELLED');

  // Invalid format and unknown ticket ID return clean 400 & 404
  assert.equal(
    (await requestApi('/api/events/tickets/bad!format', { headers: { Authorization: `Bearer ${tokenOwner}` } })).status,
    400
  );
  assert.equal(
    (await requestApi('/api/events/tickets/IEEE-EVT-9999-ABCDEF', { headers: { Authorization: `Bearer ${tokenOwner}` } })).status,
    404
  );
});
