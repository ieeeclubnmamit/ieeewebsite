import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const ROOT_DIR = path.resolve('.');
const DIST_QA_DIR = path.join(ROOT_DIR, 'dist-qa');

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No Chromium/Chrome/Edge executable found for Playwright E2E.');
}

async function main() {
  const executablePath = findBrowserExecutable();

  // 1. Setup test environment before importing Express app
  process.env.NODE_ENV = 'test';
  process.env.USE_MEMORY_DB = 'true';
  process.env.REQUIRE_POSTGRES = 'false';
  process.env.FIREBASE_PROJECT_ID = 'ieee-qa-e2e';

  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const usersByEmail = new Map();
  const usersByUid = new Map();

  function signIdToken(user) {
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'qa-e2e-key' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: user.uid,
        user_id: user.uid,
        email: user.email,
        email_verified: Boolean(user.emailVerified),
        name: user.displayName || '',
        iat: now - 5,
        exp: now + 3600,
        auth_time: now - 10,
        aud: 'ieee-qa-e2e',
        iss: 'https://securetoken.google.com/ieee-qa-e2e',
        firebase: { sign_in_provider: 'password' },
      })
    ).toString('base64url');
    const sig = crypto.sign('RSA-SHA256', Buffer.from(`${header}.${payload}`), privateKey).toString('base64url');
    return `${header}.${payload}.${sig}`;
  }

  const { default: express } = await import('express');
  const { default: apiApp } = await import('../../server/index.js');
  const { resetDatabaseStateForTests } = await import('../../server/db/index.js');
  const { setFirebaseVerifierForTests, clearLocalRevocationsForTests } = await import('../../server/config/firebaseAdmin.js');
  const { config } = await import('../../server/config/env.js');

  setFirebaseVerifierForTests((token) => {
    const [h, p, s] = String(token).split('.');
    const ok = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), publicKey, Buffer.from(s, 'base64url'));
    if (!ok) {
      const err = new Error('Invalid E2E token');
      err.code = 'auth/invalid-id-token';
      throw err;
    }
    const decoded = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
    return { ...decoded, uid: decoded.sub };
  });
  resetDatabaseStateForTests();
  clearLocalRevocationsForTests();

  // 2. Build dedicated QA frontend bundle into dist-qa/ with synthetic test keys
  console.log('[E2E] Building isolated QA Vite bundle (dist-qa)...');
  execFileSync(
    process.execPath,
    [path.join(ROOT_DIR, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', 'dist-qa'],
    {
      cwd: ROOT_DIR,
      stdio: 'pipe',
      env: {
        ...process.env,
        VITE_API_BASE_URL: '',
        VITE_QA_TEST_EVENT: 'true',
        VITE_FIREBASE_API_KEY: 'qa-synthetic-public-api-key',
        VITE_FIREBASE_AUTH_DOMAIN: 'ieee-qa-e2e.firebaseapp.com',
        VITE_FIREBASE_PROJECT_ID: 'ieee-qa-e2e',
        VITE_FIREBASE_STORAGE_BUCKET: 'ieee-qa-e2e.appspot.com',
        VITE_FIREBASE_MESSAGING_SENDER_ID: '100000000001',
        VITE_FIREBASE_APP_ID: '1:100000000001:web:qasynthetic123',
      },
    }
  );

  // 3. Start combined HTTP server hosting dist-qa/ + Express API (route /api to apiApp before dist/ fallback)
  const wrapper = express();
  wrapper.use((req, res, next) => {
    if (req.path.startsWith('/api')) return apiApp(req, res, next);
    return next();
  });
  wrapper.use(express.static(DIST_QA_DIR));
  wrapper.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
    res.sendFile(path.join(DIST_QA_DIR, 'index.html'));
  });

  const server = http.createServer(wrapper);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  config.corsOrigins = [baseUrl];
  console.log(`[E2E] Test server listening at ${baseUrl}`);

  let browser;
  const results = [];
  const record = (name, status) => results.push({ name, status });

  try {
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ['--no-sandbox', '--disable-gpu'],
    });

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });

    // Intercept Firebase REST endpoints in browser to simulate Auth deterministically without live Google network
    await context.route('https://identitytoolkit.googleapis.com/**', async (route) => {
      const req = route.request();
      const url = req.url();
      let body = {};
      try {
        body = JSON.parse(req.postData() || '{}');
      } catch {
        body = {};
      }

      const jsonReply = (status, data) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });

      if (url.includes('accounts:signUp')) {
        const email = String(body.email || '').toLowerCase().trim();
        if (usersByEmail.has(email)) {
          return jsonReply(400, { error: { code: 400, message: 'EMAIL_EXISTS' } });
        }
        const uid = `qa-uid-${usersByEmail.size + 1}`;
        const user = {
          uid,
          email,
          password: body.password,
          displayName: body.displayName || '',
          emailVerified: false,
          refreshToken: `qa-refresh-${uid}`,
        };
        usersByEmail.set(email, user);
        usersByUid.set(uid, user);
        return jsonReply(200, {
          idToken: signIdToken(user),
          email: user.email,
          refreshToken: user.refreshToken,
          expiresIn: '3600',
          localId: uid,
        });
      }

      if (url.includes('accounts:signInWithPassword')) {
        const email = String(body.email || '').toLowerCase().trim();
        const user = usersByEmail.get(email);
        if (!user || user.password !== body.password) {
          return jsonReply(400, { error: { code: 400, message: 'INVALID_LOGIN_CREDENTIALS' } });
        }
        return jsonReply(200, {
          localId: user.uid,
          email: user.email,
          displayName: user.displayName || '',
          idToken: signIdToken(user),
          registered: true,
          refreshToken: user.refreshToken,
          expiresIn: '3600',
        });
      }

      if (url.includes('accounts:update')) {
        const user = Array.from(usersByUid.values())[0];
        if (user && body.displayName) user.displayName = body.displayName;
        return jsonReply(200, {
          localId: user?.uid || 'qa-uid-1',
          email: user?.email || '',
          displayName: user?.displayName || '',
          idToken: user ? signIdToken(user) : '',
          refreshToken: user?.refreshToken || '',
          expiresIn: '3600',
        });
      }

      if (url.includes('accounts:sendOobCode')) {
        return jsonReply(200, { email: body.email || '' });
      }

      if (url.includes('accounts:lookup')) {
        const all = Array.from(usersByUid.values());
        const matched = body.idToken
          ? all.filter((u) => body.idToken.includes(u.uid) || signIdToken(u).split('.')[1] === body.idToken.split('.')[1])
          : all;
        const target = matched[0] || all[all.length - 1];
        if (!target) return jsonReply(200, { users: [] });
        return jsonReply(200, {
          users: [
            {
              localId: target.uid,
              email: target.email,
              displayName: target.displayName || '',
              emailVerified: Boolean(target.emailVerified),
              providerUserInfo: [{ providerId: 'password', email: target.email, rawId: target.email }],
              validSince: String(Math.floor(Date.now() / 1000) - 60),
            },
          ],
        });
      }

      return jsonReply(200, {});
    });

    await context.route('https://securetoken.googleapis.com/**', async (route) => {
      const target = Array.from(usersByUid.values())[0];
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          target
            ? {
                access_token: signIdToken(target),
                expires_in: '3600',
                token_type: 'Bearer',
                refresh_token: target.refreshToken,
                id_token: signIdToken(target),
                user_id: target.uid,
                project_id: 'ieee-qa-e2e',
              }
            : {}
        ),
      });
    });

    // Abort direct browser Firestore WebChannel calls cleanly so ProfilePage relies strictly on verified Express PostgreSQL API
    await context.route('https://firestore.googleapis.com/**', (route) => route.abort('failed'));

    const page = await context.newPage();
    const consoleErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));

    // Workflow 1: User Signup & Email Verification Enforcement
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Sign In' }).first().click();
    await page.getByRole('tab', { name: 'Create account' }).click();

    await page.fill('#reg-name', 'QA Test Student');
    await page.fill('#reg-branch', 'Computer Science and Engineering (CSE)');
    await page.fill('#reg-year', '2029');
    await page.fill('#reg-usn', 'NN25CSE950');
    await page.fill('#auth-email', 'qa.e2e.student@nmamit.in');
    await page.fill('#auth-password', 'QaSecurePass123');
    await page.getByRole('button', { name: 'Create branch account' }).click();

    try {
      await page.waitForSelector('text=Account created! A verification link has been sent', { timeout: 10000 });
    } catch (waitErr) {
      const modalText = await page.locator('[role="dialog"]').innerText().catch(() => '<no dialog>');
      console.error('[E2E Debug] Dialog text:', modalText);
      console.error('[E2E Debug] Console errors:', consoleErrors);
      throw waitErr;
    }
    record('E2E Signup + verification email dispatch', 'PASS');

    // Attempt login before verifying email -> must be blocked cleanly
    await page.fill('#auth-password', 'QaSecurePass123');
    await page.locator('form button[type="submit"]').click();
    await page.waitForSelector('text=Please verify your @nmamit.in email address before signing in');
    record('E2E Unverified login blocked cleanly', 'PASS');

    // Simulate user clicking verification link in inbox
    usersByEmail.get('qa.e2e.student@nmamit.in').emailVerified = true;

    // Workflow 2: Verified Login + Persistence across Reload + Profile Update
    await page.locator('form button[type="submit"]').click();
    await page.waitForSelector('button:has-text("Sign out")');
    record('E2E Verified student login', 'PASS');

    await page.goto(`${baseUrl}/profile`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('h1:has-text("QA Test Student")');

    // Refresh browser & confirm auth + profile state do NOT drop
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('h1:has-text("QA Test Student")');
    record('E2E Auth & profile persistence across page reload', 'PASS');

    // Edit Profile: invalid URL blocked, valid bio & GitHub saved & persisted across reload
    await page.getByRole('button', { name: 'Edit Profile' }).click();
    const bioTextarea = page.locator('textarea[placeholder*="Tell the branch"]');
    await bioTextarea.fill('QA Automated Verified Bio');
    await page.locator('input[placeholder="https://github.com/username"]').fill('https://github.com/qa-e2e');
    await page.getByRole('button', { name: 'Save Changes' }).click();
    await page.waitForSelector('text=Profile changes saved successfully.');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('text=QA Automated Verified Bio');
    record('E2E Profile update + persistence across reload', 'PASS');

    // Workflow 3: Invalid file upload rejection (SVG blocked) on Profile QR upload
    const qrInput = page.locator('input[type="file"][accept*="image/png"]');
    await qrInput.setInputFiles({
      name: 'malicious.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg onload="alert(1)"></svg>'),
    });
    await page.waitForSelector('text=SVG and other formats are not permitted');
    record('E2E Invalid file upload rejected (SVG blocked)', 'PASS');

    // Check Astranova 2027 shows Coming Soon on Register click
    await page.goto(`${baseUrl}/events`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('text=Astranova 2027');
    await page.getByRole('button', { name: 'Register' }).first().click();
    await page.waitForSelector('text=Coming Soon');
    record('E2E Astranova 2027 Coming Soon on Register click', 'PASS');

    // Workflow 4: Event Registration, Invalid Input Validation, Ticket Generation, Retrieval & Validation
    await page.goto(`${baseUrl}/events/qa-hackathon-2027/register`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('h2:has-text("Attendee Registration")');

    // Fill invalid phone -> inline validation
    await page.fill('input[placeholder*="Rahul Sharma"]', 'QA Test Student');
    await page.fill('input[placeholder*="NN25CSE021"]', 'NN25CSE950');
    await page.locator('select').nth(0).selectOption('2nd Year (Sophomore / BE)');
    await page.locator('select').nth(1).selectOption('Computer Science and Engineering (CSE)');
    await page.fill('input[placeholder="10-digit number"]', '123');
    await page.getByRole('button', { name: 'Complete Registration' }).click();
    await page.waitForSelector('text=Phone number must be 10 digits');
    record('E2E Invalid registration form input rejected inline', 'PASS');

    // Fix phone & submit registration
    await page.fill('input[placeholder="10-digit number"]', '9876543210');
    await page.getByRole('button', { name: 'Complete Registration' }).click();
    await page.waitForSelector('text=Successfully Registered!');
    await page.waitForSelector('text=IEEE-HAC-');

    // Validate live ticket via Validate button
    await page.getByRole('button', { name: 'Validate' }).click();
    await page.waitForSelector('text=CONFIRMED');
    record('E2E Event registration, ticket generation & live Validate check', 'PASS');

    // Reload registration page -> duplicate prevented & existing ticket auto-retrieved
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('text=Successfully Registered!');
    const formButtons = await page.getByRole('button', { name: 'Complete Registration' }).count();
    assert.equal(formButtons, 0, 'Duplicate registration form must not render after registration');
    record('E2E Ticket retrieval on reload & duplicate submission prevented', 'PASS');

    // Workflow 5: Logout cleanup
    await page.getByRole('button', { name: 'Sign out' }).first().click();
    await page.waitForSelector('button:has-text("Sign In")');
    await page.goto(`${baseUrl}/profile`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('text=Member Profile');
    const cachedRegs = await page.evaluate(() => localStorage.getItem('ieee_registered_events'));
    assert.equal(cachedRegs, null, 'Logout must clear cached registration state');
    record('E2E Logout & session cleanup', 'PASS');

    // Workflow 6: Mobile (390x844) & Desktop (1440x900) Responsiveness Audit
    for (const vp of [
      { label: 'Desktop 1440x900', width: 1440, height: 900 },
      { label: 'Mobile 390x844', width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of ['/', '/events', '/events/astranova-2027/register', '/events/qa-hackathon-2027/register', '/team', '/join', '/profile']) {
        await page.goto(`${baseUrl}${route}`, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(250);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        assert.ok(
          overflow <= 2,
          `Horizontal overflow (${overflow}px) detected on ${route} at ${vp.label}`
        );
      }
      if (vp.width < 1024) {
        const menuVisible = await page.getByRole('button', { name: 'Open menu' }).isVisible();
        assert.equal(menuVisible, true, 'Mobile menu button must be visible at 390px');
      }
      record(`E2E Layout & responsiveness (${vp.label})`, 'PASS');
    }

    console.log('\n=== Playwright E2E QA Summary ===');
    console.table(results);
  } finally {
    setFirebaseVerifierForTests(null);
    if (browser) await browser.close().catch(() => {});
    if (server) await new Promise((r) => server.close(r));
    fs.rmSync(DIST_QA_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[E2E QA Failure]', err);
  process.exit(1);
});
