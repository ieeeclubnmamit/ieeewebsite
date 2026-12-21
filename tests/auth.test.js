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
import fs from 'node:fs';
import path from 'node:path';
import { PassThrough, Writable } from 'node:stream';

const { default: app } = await import('../server/index.js');
const { dbPool } = await import('../server/db/index.js');
const {
  verifyFirebaseIdToken,
  setFirebaseVerifierForTests,
  clearLocalRevocationsForTests,
} = await import('../server/config/firebaseAdmin.js');
const { normalizeRole } = await import('../server/utils/validation.js');

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

function createToken({
  uid = 'student-1',
  email = 'nn25cse010@nmamit.in',
  email_verified = true,
  name = 'Test Student',
  provider = 'password',
  expiresInSec = 3600,
  iatOffsetSec = 0,
  disabled = false,
} = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'auth-test-key' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: uid,
      user_id: uid,
      email,
      email_verified,
      name,
      iat: now + iatOffsetSec,
      exp: now + expiresInSec,
      auth_time: now - 5,
      aud: 'ieee-test-project',
      iss: 'https://securetoken.google.com/ieee-test-project',
      firebase: { sign_in_provider: provider },
      disabled,
    })
  ).toString('base64url');
  const signingInput = `${header}.${payload}`;
  const sig = crypto.sign('RSA-SHA256', Buffer.from(signingInput), privateKey).toString('base64url');
  return `${signingInput}.${sig}`;
}

function offlineVerifier(token) {
  const parts = String(token).split('.');
  if (parts.length !== 3) {
    const err = new Error('Malformed token');
    err.code = 'auth/argument-error';
    throw err;
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  if (header.alg !== 'RS256') {
    const err = new Error('Invalid alg');
    err.code = 'auth/invalid-id-token';
    throw err;
  }
  const valid = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${headerB64}.${payloadB64}`),
    publicKey,
    Buffer.from(sigB64, 'base64url')
  );
  if (!valid) {
    const err = new Error('Invalid signature');
    err.code = 'auth/invalid-id-token';
    throw err;
  }
  const now = Math.floor(Date.now() / 1000);
  if (payload.exp <= now) {
    const err = new Error('Token expired');
    err.code = 'auth/id-token-expired';
    throw err;
  }
  if (payload.disabled) {
    const err = new Error('Account disabled');
    err.code = 'auth/user-disabled';
    throw err;
  }
  return { ...payload, uid: payload.sub };
}

function inject(reqPath, { method = 'GET', headers = {}, body = null, remoteAddress = '10.10.0.1' } = {}) {
  return new Promise((resolve, reject) => {
    const reqSock = new PassThrough();
    reqSock.remoteAddress = remoteAddress;
    reqSock.encrypted = false;

    const resSock = new Writable({ write(_c, _e, cb) { cb(); } });
    resSock.remoteAddress = remoteAddress;

    const req = new http.IncomingMessage(reqSock);
    req.method = method.toUpperCase();
    req.url = reqPath;
    req.headers = {
      host: 'ieee.nmamit.in',
      ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])),
    };

    let bodyBuf = null;
    if (body !== null && body !== undefined) {
      bodyBuf = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8');
      req.headers['content-length'] = String(bodyBuf.length);
      if (!req.headers['content-type']) req.headers['content-type'] = 'application/json';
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
      resolve({
        status: res.statusCode,
        headers: res.getHeaders(),
        json: async () => JSON.parse(raw),
      });
    });
    res.on('error', reject);
    app(req, res);
    if (bodyBuf) req.push(bodyBuf);
    req.push(null);
  });
}

test.beforeEach(() => {
  dbPool.resetForTests();
  clearLocalRevocationsForTests();
  setFirebaseVerifierForTests(offlineVerifier);
});

test.after(() => {
  setFirebaseVerifierForTests(null);
});

test('Auth Flow A: Real Firebase Admin SDK rejects malformed tokens without test override', async () => {
  setFirebaseVerifierForTests(null);
  await assert.rejects(() => verifyFirebaseIdToken('not-a-jwt'), (err) => err.status === 401 && err.code === 'INVALID_TOKEN');
  await assert.rejects(() => verifyFirebaseIdToken(''), (err) => err.status === 401);
});

test('Auth Flow B: Signup/Login sync preserves existing accounts & registrations without duplicates', async () => {
  // Seed pre-existing user & registration using a legacy UID for the same verified college email
  dbPool.indexUser({
    uid: 'legacy-usr-99',
    email: 'nn25cse010@nmamit.in',
    collegeEmail: 'nn25cse010@nmamit.in',
    name: 'Existing Student',
    usn: 'NN25CSE010',
    branch: 'CSE',
    year: '2029',
    bio: 'Preserved bio from legacy profile',
    role: 'member',
    createdAt: '2026-01-01T00:00:00.000Z',
  });
  dbPool.registrations.push({
    ticketId: 'IEEE-LEGACY-1',
    userUid: 'legacy-usr-99',
    eventId: 'techtide-2027',
    eventTitle: 'TechTide 2027',
    name: 'Existing Student',
    usn: 'NN25CSE010',
    email: 'nn25cse010@nmamit.in',
    status: 'CONFIRMED',
  });

  // Student signs in via Firebase Auth with Firebase UID
  const fbToken = createToken({ uid: 'firebase-uid-10', email: 'nn25cse010@nmamit.in', name: 'Existing Student' });
  const syncRes = await inject('/api/auth/session', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fbToken}` },
  });
  assert.equal(syncRes.status, 200);
  const syncJson = await syncRes.json();
  assert.equal(syncJson.authProvider, 'firebase');
  assert.equal(syncJson.user.uid, 'firebase-uid-10');
  assert.equal(syncJson.user.bio, 'Preserved bio from legacy profile');
  assert.equal(syncJson.user.role, 'student');

  // Verify NO duplicate user was created (still exactly 1 user in DB)
  assert.equal(dbPool.users.size, 1);

  // Verify preserved registration now belongs to Firebase UID & is accessible
  const regRes = await inject('/api/events/registrations', {
    headers: { Authorization: `Bearer ${fbToken}` },
  });
  assert.equal(regRes.status, 200);
  const regJson = await regRes.json();
  assert.equal(regJson.count, 1);
  assert.equal(regJson.data[0].ticketId, 'IEEE-LEGACY-1');
  assert.equal(regJson.data[0].userUid, 'firebase-uid-10');
});

test('Auth Flow C: Logout revokes active session tokens and clears legacy cookies', async () => {
  const token = createToken({ uid: 'logout-uid-1', email: 'nn25cse020@nmamit.in', iatOffsetSec: -5 });

  // Active token succeeds initially
  const meBefore = await inject('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(meBefore.status, 200);

  // Logout revokes token & clears legacy cookies
  const logoutRes = await inject('/api/auth/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(logoutRes.status, 200);
  const logoutJson = await logoutRes.json();
  assert.equal(logoutJson.revoked, true);
  const setCookies = Array.isArray(logoutRes.headers['set-cookie']) ? logoutRes.headers['set-cookie'] : [];
  assert.ok(setCookies.some((c) => c.startsWith('ieee_session=;')));

  // Reusing the pre-logout token is rejected with 401 TOKEN_REVOKED
  const meAfter = await inject('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(meAfter.status, 401);
  assert.equal((await meAfter.json()).code, 'TOKEN_REVOKED');

  // Re-authenticating with a newly minted token after logout succeeds
  const freshToken = createToken({ uid: 'logout-uid-1', email: 'nn25cse020@nmamit.in', iatOffsetSec: 5 });
  const meFresh = await inject('/api/auth/me', {
    headers: { Authorization: `Bearer ${freshToken}` },
  });
  assert.equal(meFresh.status, 200);
});

test('Auth Flow D: Disabled users, expired tokens, and email verification states', async () => {
  const disabledToken = createToken({ uid: 'disabled-1', disabled: true });
  const disabledRes = await inject('/api/auth/me', {
    headers: { Authorization: `Bearer ${disabledToken}` },
  });
  assert.equal(disabledRes.status, 403);
  assert.equal((await disabledRes.json()).code, 'USER_DISABLED');

  const unverifiedToken = createToken({ uid: 'unverified-1', email_verified: false });
  // Status endpoint reports emailVerified: false without erroring on auth
  const statusRes = await inject('/api/auth/status', {
    headers: { Authorization: `Bearer ${unverifiedToken}` },
  });
  assert.equal(statusRes.status, 200);
  assert.equal((await statusRes.json()).emailVerified, false);

  // Operations requiring verified accounts reject unverified users with 403 EMAIL_NOT_VERIFIED
  for (const [method, url] of [
    ['GET', '/api/profile/unverified-1'],
    ['PUT', '/api/profile/unverified-1'],
    ['GET', '/api/events/registrations'],
    ['POST', '/api/events/techtide-2027/register'],
  ]) {
    const r = await inject(url, {
      method,
      headers: { Authorization: `Bearer ${unverifiedToken}` },
      body: method === 'GET' ? undefined : {},
    });
    assert.equal(r.status, 403, `Expected 403 EMAIL_NOT_VERIFIED on ${method} ${url}`);
    assert.equal((await r.json()).code, 'EMAIL_NOT_VERIFIED');
  }
});

test('Auth Flow E: Role normalization & frontend credential isolation checks', () => {
  assert.equal(normalizeRole('member'), 'student');
  assert.equal(normalizeRole('student'), 'student');
  assert.equal(normalizeRole('officer'), 'event_coordinator');
  assert.equal(normalizeRole('event_coordinator'), 'event_coordinator');
  assert.equal(normalizeRole('admin'), 'admin');
  assert.equal(normalizeRole('superadmin'), null);

  // Ensure Firebase Admin credentials or server env secrets never appear inside src/
  const srcRoot = path.resolve('src');
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });
  for (const filePath of walk(srcRoot)) {
    const content = fs.readFileSync(filePath, 'utf8');
    assert.equal(content.includes('firebase-admin'), false, `Frontend file must not import firebase-admin: ${filePath}`);
    assert.equal(content.includes('FIREBASE_PRIVATE_KEY'), false, `Frontend file must not reference admin keys: ${filePath}`);
    assert.equal(content.includes('FIREBASE_SERVICE_ACCOUNT'), false, `Frontend file must not reference service account: ${filePath}`);
  }
});
