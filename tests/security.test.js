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
const { dbPool } = await import('../server/db/index.js');
const {
  setFirebaseVerifierForTests,
  clearLocalRevocationsForTests,
} = await import('../server/config/firebaseAdmin.js');
const { enforceHttpsMiddleware, createHelmetMiddleware } = await import('../server/middleware/security.js');
const { errorHandler } = await import('../server/middleware/errorHandler.js');
const { config } = await import('../server/config/env.js');
const { decodeQrFromImage, validateImageMagicBytesBuffer } = await import('../src/lib/qrHelper.js');

// Generate RSA-2048 keypair for offline Firebase ID token simulation
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

function createSignedRs256Token({
  uid = 'student-uid-1',
  email = 'nn25cse001@nmamit.in',
  email_verified = true,
  name = 'Student One',
  provider = 'google.com',
  aud = 'ieee-test-project',
  iss = 'https://securetoken.google.com/ieee-test-project',
  expiresInSec = 3600,
  iatOffsetSec = 0,
  disabled = false,
  extraClaims = {},
} = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'test-key-1' })).toString('base64url');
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
      aud,
      iss,
      firebase: { sign_in_provider: provider },
      ...(disabled ? { disabled: true } : {}),
      ...extraClaims,
    })
  ).toString('base64url');
  const signingInput = `${header}.${payload}`;
  const sig = crypto.sign('RSA-SHA256', Buffer.from(signingInput), privateKey).toString('base64url');
  return `${signingInput}.${sig}`;
}

function verifyOfflineTestToken(token) {
  const parts = String(token).split('.');
  if (parts.length !== 3) {
    const err = new Error('Malformed token');
    err.code = 'auth/argument-error';
    throw err;
  }
  const [headerB64, payloadB64, sigB64] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    const err = new Error('Malformed JWT segments');
    err.code = 'auth/argument-error';
    throw err;
  }
  if (header.alg !== 'RS256') {
    const err = new Error('Invalid signing algorithm');
    err.code = 'auth/invalid-id-token';
    throw err;
  }
  const ok = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${headerB64}.${payloadB64}`),
    publicKey,
    Buffer.from(sigB64 || '', 'base64url')
  );
  if (!ok) {
    const err = new Error('Invalid signature');
    err.code = 'auth/invalid-id-token';
    throw err;
  }
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp === 'number' && payload.exp <= now) {
    const err = new Error('Firebase ID token has expired');
    err.code = 'auth/id-token-expired';
    throw err;
  }
  if (payload.aud !== 'ieee-test-project' || payload.iss !== 'https://securetoken.google.com/ieee-test-project') {
    const err = new Error('Invalid audience or issuer');
    err.code = 'auth/invalid-id-token';
    throw err;
  }
  if (payload.disabled) {
    const err = new Error('User disabled');
    err.code = 'auth/user-disabled';
    throw err;
  }
  return { ...payload, uid: payload.sub };
}

function injectRequest(path, { method = 'GET', headers = {}, body = null, remoteAddress = '127.0.0.1' } = {}) {
  return new Promise((resolve, reject) => {
    const reqSock = new PassThrough();
    reqSock.remoteAddress = remoteAddress;
    reqSock.encrypted = false;

    const resSock = new Writable({
      write(_chunk, _enc, cb) {
        cb();
      },
    });
    resSock.remoteAddress = remoteAddress;
    resSock.encrypted = false;

    const req = new http.IncomingMessage(reqSock);
    req.method = method.toUpperCase();
    req.url = path;

    const lowerHeaders = { host: 'ieee.nmamit.in' };
    for (const [k, v] of Object.entries(headers)) {
      if (v !== undefined) lowerHeaders[k.toLowerCase()] = v;
    }

    let bodyBuf = null;
    if (body !== null && body !== undefined) {
      const str = typeof body === 'string' ? body : JSON.stringify(body);
      bodyBuf = Buffer.from(str, 'utf8');
      lowerHeaders['content-length'] = String(bodyBuf.length);
      if (!lowerHeaders['content-type']) {
        lowerHeaders['content-type'] = 'application/json';
      }
    }
    req.headers = lowerHeaders;

    const res = new http.ServerResponse(req);
    res.assignSocket(resSock);

    const chunks = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = (chunk, encoding, cb) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === 'string' ? encoding : undefined));
      }
      return origWrite(chunk, encoding, cb);
    };

    res.end = (chunk, encoding, cb) => {
      if (chunk && typeof chunk !== 'function') {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === 'string' ? encoding : undefined));
      }
      return origEnd(chunk, encoding, cb);
    };

    res.on('finish', () => {
      reqSock.destroy();
      resSock.destroy();
      const rawBody = Buffer.concat(chunks).toString('utf8');
      const resHeaders = res.getHeaders();
      resolve({
        status: res.statusCode,
        headers: {
          get(name) {
            const val = resHeaders[name.toLowerCase()];
            if (Array.isArray(val)) return val.join(', ');
            return val === undefined ? null : String(val);
          },
          getSetCookie() {
            const sc = resHeaders['set-cookie'];
            if (!sc) return [];
            return Array.isArray(sc) ? sc : [String(sc)];
          },
        },
        async json() {
          return JSON.parse(rawBody);
        },
        async text() {
          return rawBody;
        },
      });
    });

    res.on('error', reject);
    app(req, res);

    if (bodyBuf) {
      req.push(bodyBuf);
    }
    req.push(null);
  });
}

test.beforeEach(() => {
  dbPool.resetForTests();
  clearLocalRevocationsForTests();
  setFirebaseVerifierForTests(verifyOfflineTestToken);
});

test.after(() => {
  setFirebaseVerifierForTests(null);
});

test('1. Firebase ID Token Verification & Rejection of Forged/Expired/Unverified Tokens', async () => {
  // Missing token -> 401
  const noAuth = await injectRequest('/api/auth/me');
  assert.equal(noAuth.status, 401);

  // Unsigned alg:none token -> 401
  const algNoneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const algNonePayload = Buffer.from(
    JSON.stringify({ sub: 'student-uid-1', email: 'nn25cse001@nmamit.in', email_verified: true })
  ).toString('base64url');
  const algNoneRes = await injectRequest('/api/auth/me', {
    headers: { Authorization: `Bearer ${algNoneHeader}.${algNonePayload}.` },
  });
  assert.equal(algNoneRes.status, 401);

  // Expired token -> 401 with TOKEN_EXPIRED
  const expiredToken = createSignedRs256Token({ expiresInSec: -120 });
  const expRes = await injectRequest('/api/auth/me', {
    headers: { Authorization: `Bearer ${expiredToken}` },
  });
  assert.equal(expRes.status, 401);
  const expJson = await expRes.json();
  assert.equal(expJson.code, 'TOKEN_EXPIRED');

  // Wrong audience -> 401
  const wrongAudToken = createSignedRs256Token({ aud: 'wrong-project' });
  const audRes = await injectRequest('/api/auth/me', {
    headers: { Authorization: `Bearer ${wrongAudToken}` },
  });
  assert.equal(audRes.status, 401);

  // Anonymous provider -> 403
  const anonToken = createSignedRs256Token({ provider: 'anonymous' });
  const anonRes = await injectRequest('/api/auth/me', {
    headers: { Authorization: `Bearer ${anonToken}` },
  });
  assert.equal(anonRes.status, 403);

  // Unverified email -> 403 EMAIL_NOT_VERIFIED
  const unverifiedToken = createSignedRs256Token({ email_verified: false });
  const unvRes = await injectRequest('/api/auth/me', {
    headers: { Authorization: `Bearer ${unverifiedToken}` },
  });
  assert.equal(unvRes.status, 403);
  assert.equal((await unvRes.json()).code, 'EMAIL_NOT_VERIFIED');

  // Non-college domain -> 403
  const gmailToken = createSignedRs256Token({ email: 'attacker@gmail.com' });
  const gmailRes = await injectRequest('/api/auth/me', {
    headers: { Authorization: `Bearer ${gmailToken}` },
  });
  assert.equal(gmailRes.status, 403);

  // Valid college token -> 200 & safe user object with 'student' role
  const validToken = createSignedRs256Token();
  const okRes = await injectRequest('/api/auth/me', {
    headers: { Authorization: `Bearer ${validToken}` },
  });
  assert.equal(okRes.status, 200);
  const okData = await okRes.json();
  assert.equal(okData.success, true);
  assert.equal(okData.user.uid, 'student-uid-1');
  assert.equal(okData.user.role, 'student');
  assert.equal('passwordHash' in okData.user, false);

  // Removed legacy JWT auth routes -> 404
  for (const legacyPath of ['/api/auth/register', '/api/auth/login', '/api/auth/refresh']) {
    const res = await injectRequest(legacyPath, {
      method: 'POST',
      body: { email: 'fake@nmamit.in', password: 'password123' },
    });
    assert.equal(res.status, 404, `Expected removed legacy route ${legacyPath} to return 404`);
  }
});

test('2. Event Registrations Protection & Student Record Isolation (No IDOR)', async () => {
  const tokenA = createSignedRs256Token({ uid: 'uid-a', email: 'nn25cse001@nmamit.in', name: 'Alice' });
  const tokenB = createSignedRs256Token({ uid: 'uid-b', email: 'nn25cse002@nmamit.in', name: 'Bob' });

  // Unauthenticated lookup & registration rejected
  const unauthLookup = await injectRequest('/api/events/registrations?usn=NN25CSE001');
  assert.equal(unauthLookup.status, 401);

  const unauthReg = await injectRequest('/api/events/qa-hackathon-2027/register', {
    method: 'POST',
    body: { name: 'Anon', usn: 'NN25CSE001', year: '2nd Year', branch: 'CSE', email: 'nn25cse001@nmamit.in' },
  });
  assert.equal(unauthReg.status, 401);

  // Student A cannot register using Student B's email
  const spoofReg = await injectRequest('/api/events/qa-hackathon-2027/register', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: {
      name: 'Alice',
      usn: 'NN25CSE001',
      year: '2nd Year',
      branch: 'CSE',
      email: 'nn25cse002@nmamit.in',
    },
  });
  assert.equal(spoofReg.status, 403);

  // Past event with registrationLink cannot be registered for
  const pastReg = await injectRequest('/api/events/bc-meet-2/register', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: {
      name: 'Alice',
      usn: 'NN25CSE001',
      year: '2nd Year',
      branch: 'CSE',
      email: 'nn25cse001@nmamit.in',
    },
  });
  assert.equal(pastReg.status, 400);

  // Student A & Student B register for upcoming event
  const regA = await injectRequest('/api/events/qa-hackathon-2027/register', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: {
      name: 'Alice',
      usn: 'NN25CSE001',
      year: '2nd Year',
      branch: 'CSE',
      email: 'nn25cse001@nmamit.in',
      phone: '9876543210',
    },
  });
  assert.equal(regA.status, 201);

  const regB = await injectRequest('/api/events/qa-hackathon-2027/register', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenB}` },
    body: {
      name: 'Bob',
      usn: 'NN25CSE002',
      year: '2nd Year',
      branch: 'CSE',
      email: 'nn25cse002@nmamit.in',
      phone: '9876543211',
    },
  });
  assert.equal(regB.status, 201);

  // Student A sees ONLY their own record
  const listA = await injectRequest('/api/events/registrations', {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(listA.status, 200);
  const dataA = await listA.json();
  assert.equal(dataA.count, 1);
  assert.equal(dataA.data[0].email, 'nn25cse001@nmamit.in');

  // Student A cannot query Student B's email or USN
  const idorEmail = await injectRequest('/api/events/registrations?email=nn25cse002@nmamit.in', {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(idorEmail.status, 403);

  const idorUsn = await injectRequest('/api/events/registrations?usn=NN25CSE002', {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(idorUsn.status, 403);
});

test('3. Profile Authorization, Privilege Escalation Prevention & RBAC Coordinator/Admin APIs', async () => {
  const tokenA = createSignedRs256Token({ uid: 'uid-a', email: 'nn25cse001@nmamit.in', name: 'Alice' });
  const tokenB = createSignedRs256Token({ uid: 'uid-b', email: 'nn25cse002@nmamit.in', name: 'Bob' });
  const coordToken = createSignedRs256Token({ uid: 'coord-uid-1', email: 'coord@nmamit.in', name: 'Coordinator' });
  const adminToken = createSignedRs256Token({ uid: 'admin-uid-1', email: 'admin@nmamit.in', name: 'Branch Admin' });

  await injectRequest('/api/auth/me', { headers: { Authorization: `Bearer ${tokenA}` } });
  await injectRequest('/api/auth/me', { headers: { Authorization: `Bearer ${tokenB}` } });

  // Unauthenticated profile read -> 401
  const unauthProf = await injectRequest('/api/profile/uid-a');
  assert.equal(unauthProf.status, 401);

  // Student A cannot read or edit Student B's profile -> 403
  const readB = await injectRequest('/api/profile/uid-b', {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(readB.status, 403);

  const writeB = await injectRequest('/api/profile/uid-b', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: { bio: 'Hacked' },
  });
  assert.equal(writeB.status, 403);

  // Event coordinator cannot read or edit Student B's private profile -> 403
  const coordProfileRead = await injectRequest('/api/profile/uid-b', {
    headers: { Authorization: `Bearer ${coordToken}` },
  });
  assert.equal(coordProfileRead.status, 403);

  // Student A attempts role escalation & email override on own profile -> role & email stay locked
  const escRes = await injectRequest('/api/profile/uid-a', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: {
      role: 'admin',
      collegeEmail: 'spoof@nmamit.in',
      bio: 'Updated bio',
      socialLinks: { github: 'https://github.com/alice' },
    },
  });
  assert.equal(escRes.status, 200);
  const escBody = await escRes.json();
  assert.equal(escBody.profile.collegeEmail, 'nn25cse001@nmamit.in');
  assert.equal(escBody.profile.socialLinks.github, 'https://github.com/alice');

  const meAfter = await injectRequest('/api/auth/me', {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal((await meAfter.json()).user.role, 'student');

  // Student A & Event Coordinator cannot access /api/admin/* -> 403
  for (const path of ['/api/admin/users', '/api/admin/registrations', '/api/admin/metrics']) {
    const rStudent = await injectRequest(path, { headers: { Authorization: `Bearer ${tokenA}` } });
    assert.equal(rStudent.status, 403, `Expected 403 for student on ${path}`);

    const rCoord = await injectRequest(path, { headers: { Authorization: `Bearer ${coordToken}` } });
    assert.equal(rCoord.status, 403, `Expected 403 for coordinator on ${path}`);
  }

  // Student A cannot access /api/coordinator/* -> 403
  const studentCoordRoute = await injectRequest('/api/coordinator/registrations', {
    headers: { Authorization: `Bearer ${tokenA}` },
  });
  assert.equal(studentCoordRoute.status, 403);

  // Admin LIKE wildcard search safety & sanitized response
  const adminUsers = await injectRequest('/api/admin/users?search=%25_%27', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminUsers.status, 200);
  assert.equal((await adminUsers.json()).total, 0);

  const adminAllUsers = await injectRequest('/api/admin/users', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminAllUsers.status, 200);
  const usersJson = await adminAllUsers.json();
  assert.ok(usersJson.total >= 2);
  assert.ok(usersJson.data.every((u) => !('passwordHash' in u)));

  // Coordinator can list event registrations & update check-in status
  const regSeed = await injectRequest('/api/events/qa-hackathon-2027/register', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: {
      name: 'Alice',
      usn: 'NN25CSE001',
      year: '2nd Year',
      branch: 'CSE',
      email: 'nn25cse001@nmamit.in',
    },
  });
  assert.equal(regSeed.status, 201);
  const { ticketId } = await regSeed.json();

  const coordRegs = await injectRequest('/api/coordinator/registrations', {
    headers: { Authorization: `Bearer ${coordToken}` },
  });
  assert.equal(coordRegs.status, 200);
  assert.equal((await coordRegs.json()).count, 1);

  const coordCheckIn = await injectRequest(`/api/coordinator/registrations/${encodeURIComponent(ticketId)}/status`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${coordToken}` },
    body: { status: 'CHECKED_IN' },
  });
  assert.equal(coordCheckIn.status, 200);
  assert.equal((await coordCheckIn.json()).registration.status, 'CHECKED_IN');

  // Admin can promote student to event_coordinator
  const promoteRes = await injectRequest('/api/admin/users/uid-a/role', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: { role: 'event_coordinator' },
  });
  assert.equal(promoteRes.status, 200);
  assert.equal((await promoteRes.json()).user.role, 'event_coordinator');

  // Admin cannot demote themselves
  const selfDemote = await injectRequest('/api/admin/users/admin-uid-1/role', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: { role: 'student' },
  });
  assert.equal(selfDemote.status, 400);

  const metricsRes = await injectRequest('/api/admin/metrics', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(metricsRes.status, 200);
});

test('4. CORS Allowlist, Helmet Headers, CSP, HTTPS Enforcement, & Public Health Redaction', async () => {
  const badCors = await injectRequest('/api/events', {
    headers: { Origin: 'https://evil-attacker.com' },
  });
  assert.equal(badCors.status, 403);
  assert.equal(badCors.headers.get('access-control-allow-origin'), null);

  const goodCors = await injectRequest('/api/events', {
    headers: { Origin: 'https://ieee.nmamit.in' },
  });
  assert.equal(goodCors.status, 200);
  assert.equal(goodCors.headers.get('access-control-allow-origin'), 'https://ieee.nmamit.in');
  assert.equal(goodCors.headers.get('access-control-allow-credentials'), 'true');

  assert.equal(goodCors.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(goodCors.headers.get('x-frame-options'), 'DENY');
  assert.equal(goodCors.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(goodCors.headers.get('x-powered-by'), null);
  const csp = goodCors.headers.get('content-security-policy') || '';
  assert.ok(csp.includes("frame-ancestors 'none'"));
  assert.ok(csp.includes("base-uri 'self'"));
  const scriptSrcDirective = csp.split(';').find((d) => d.trim().startsWith('script-src')) || '';
  assert.equal(scriptSrcDirective.includes("'unsafe-inline'"), false);

  let hstsWhenEnabled = null;
  await new Promise((resolve) => {
    createHelmetMiddleware(true)(
      {},
      {
        setHeader(k, v) {
          if (k.toLowerCase() === 'strict-transport-security') hstsWhenEnabled = v;
        },
        removeHeader() {},
      },
      resolve
    );
  });
  assert.equal(hstsWhenEnabled, 'max-age=31536000; includeSubDomains; preload');

  const prevProd = config.isProduction;
  config.isProduction = true;
  try {
    let errStatus = null;
    let errPayload = null;
    errorHandler(
      new Error('DB connection string postgresql://user:secret@host failed'),
      { method: 'GET', originalUrl: '/api/test', user: { uid: 'u1' } },
      {
        headersSent: false,
        status(code) {
          errStatus = code;
          return {
            json(payload) {
              errPayload = payload;
            },
          };
        },
      },
      () => {}
    );
    assert.equal(errStatus, 500);
    assert.equal(errPayload.error, 'Internal Server Error. Please try again later.');
    assert.equal('stack' in errPayload, false);
  } finally {
    config.isProduction = prevProd;
  }

  const healthRes = await injectRequest('/api/health');
  assert.equal(healthRes.status, 200);
  const healthJson = await healthRes.json();
  assert.equal(healthJson.status, 'healthy');
  assert.equal('system' in healthJson, false);
  assert.equal('process' in healthJson, false);
  assert.equal('database' in healthJson, false);

  const prevForceHttps = config.forceHttps;
  config.forceHttps = true;
  try {
    let redirectedUrl = null;
    const mockReqGet = { path: '/events', method: 'GET', originalUrl: '/events', secure: false, headers: { host: 'ieee.nmamit.in' } };
    const mockResGet = {
      redirect(code, url) {
        this.statusCode = code;
        redirectedUrl = url;
      },
    };
    enforceHttpsMiddleware(mockReqGet, mockResGet, () => {
      throw new Error('Should not call next for insecure GET');
    });
    assert.equal(mockResGet.statusCode, 301);
    assert.equal(redirectedUrl, 'https://ieee.nmamit.in/events');
  } finally {
    config.forceHttps = prevForceHttps;
  }
});

test('5. Origin CSRF Defense, Input Validation, SQLi & SSRF Defenses', async () => {
  const tokenA = createSignedRs256Token({ uid: 'uid-a', email: 'nn25cse001@nmamit.in' });

  // Cross-origin mutating request from untrusted Origin -> 403
  const badOrigin = await injectRequest('/api/profile/uid-a', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${tokenA}`,
      Origin: 'https://evil-site.example.com',
    },
    body: { bio: 'Cross origin attempt' },
  });
  assert.equal(badOrigin.status, 403);

  // Input validation & XSS URL rejection
  const badUrl = await injectRequest('/api/profile/uid-a', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: { socialLinks: { website: 'javascript:alert(1)' } },
  });
  assert.equal(badUrl.status, 400);

  const badPhoto = await injectRequest('/api/profile/uid-a', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: { photoURL: 'http://insecure.example.com/pic.png' },
  });
  assert.equal(badPhoto.status, 400);

  const sqliUsn = await injectRequest('/api/profile/uid-a', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: { usn: "'; DROP TABLE users;--" },
  });
  assert.equal(sqliUsn.status, 400);

  // SSRF protection on pass resolver
  const unauthPass = await injectRequest('/api/resolve-ieee-pass?url=https://enterpriseapi.ieee.org/pkpass/abc123');
  assert.equal(unauthPass.status, 401);

  for (const badPassUrl of [
    'http://127.0.0.1:5000/api/health',
    'https://169.254.169.254/latest/meta-data',
    'https://evil.ieee.org/pkpass/abc123',
    'https://pay.google.com/gp/v/save/eyJhbGciOiJub25lIn0.eyJwYXlsb2FkIjp7ImdlbmVyaWNPYmplY3RzIjpbeyJpZCI6IjEyMzQ1Njc4In1dfX0.',
  ]) {
    const ssrfRes = await injectRequest(`/api/resolve-ieee-pass?url=${encodeURIComponent(badPassUrl)}`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(ssrfRes.status, 400, `Expected 400 SSRF rejection for ${badPassUrl}`);
  }
});

test('6. Rate Limiting & File Upload / QR Content Restrictions', async () => {
  const svgFile = {
    type: 'image/svg+xml',
    size: 120,
    slice() {
      return { arrayBuffer: async () => new TextEncoder().encode('<svg onload=alert(1)>').buffer };
    },
  };
  await assert.rejects(() => decodeQrFromImage(svgFile), /SVG and other formats are not permitted/i);

  const hugePng = { type: 'image/png', size: 11 * 1024 * 1024 };
  await assert.rejects(() => decodeQrFromImage(hugePng), /exceeds the 10 MB/i);

  const spoofedPng = {
    type: 'image/png',
    size: 64,
    slice() {
      return { arrayBuffer: async () => new TextEncoder().encode('<html>bad</html>').buffer };
    },
  };
  await assert.rejects(() => decodeQrFromImage(spoofedPng), /Invalid image file content/i);

  assert.equal(validateImageMagicBytesBuffer(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a])), true);
  assert.equal(validateImageMagicBytesBuffer(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), true);
  assert.equal(validateImageMagicBytesBuffer(new Uint8Array([0x3c, 0x73, 0x76, 0x67])), false);

  let hit429 = false;
  for (let i = 0; i < 25; i++) {
    const res = await injectRequest('/api/auth/session', { method: 'POST', remoteAddress: '10.0.0.99' });
    if (res.status === 429) {
      hit429 = true;
      break;
    }
  }
  assert.equal(hit429, true, 'Expected auth rate limiter to return 429 after exceeding limit');
});
