process.env.NODE_ENV = 'test';
process.env.USE_MEMORY_DB = 'true';
process.env.REQUIRE_POSTGRES = 'false';
process.env.FIREBASE_PROJECT_ID = 'ieee-test-project';
process.env.CORS_ORIGIN = 'https://ieee-nmamit.vercel.app';

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { PassThrough, Writable } from 'node:stream';

const { default: app } = await import('../server/index.js');
const { resolveApiUrl } = await import('../src/lib/firebase.js');

function probe(reqPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const reqSock = new PassThrough();
    reqSock.remoteAddress = '10.40.0.1';
    const resSock = new Writable({ write(_c, _e, cb) { cb(); } });
    const req = new http.IncomingMessage(reqSock);
    req.method = 'GET';
    req.url = reqPath;
    req.headers = { host: 'ieee-api.onrender.com', ...headers };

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
      resolve({ status: res.statusCode, headers: res.getHeaders(), body: Buffer.concat(chunks).toString('utf8') });
    });
    res.on('error', reject);
    app(req, res);
    req.push(null);
  });
}

test('Deployment 1: vercel.json SPA rewrites exclude /api/ and enforce security headers', () => {
  const raw = fs.readFileSync('vercel.json', 'utf8');
  const vercelCfg = JSON.parse(raw);

  assert.equal(vercelCfg.framework, 'vite');
  assert.equal(vercelCfg.outputDirectory, 'dist');
  assert.ok(Array.isArray(vercelCfg.rewrites) && vercelCfg.rewrites.length > 0);
  const spaRule = vercelCfg.rewrites.find((r) => r.destination === '/index.html');
  assert.ok(spaRule);
  assert.ok(spaRule.source.includes('(?!api/)'), 'SPA rewrite must exclude /api/ routes');

  const globalHeaders = vercelCfg.headers.find((h) => h.source === '/(.*)')?.headers || [];
  const headerKeys = new Set(globalHeaders.map((h) => h.key.toLowerCase()));
  for (const required of ['strict-transport-security', 'x-content-type-options', 'x-frame-options', 'referrer-policy']) {
    assert.ok(headerKeys.has(required), `Expected Vercel security header ${required}`);
  }
});

test('Deployment 2: package.json engines, scripts, render.yaml, and .gitignore protect secrets', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  assert.ok(pkg.engines?.node, 'package.json must declare Node engine version');
  assert.equal(pkg.scripts.start, 'node server/index.js');
  assert.equal(pkg.scripts.build, 'vite build');
  assert.ok(pkg.scripts.migrate);
  assert.ok(pkg.scripts['migrate:status']);

  const renderYaml = fs.readFileSync('render.yaml', 'utf8');
  assert.ok(renderYaml.includes('healthCheckPath: /api/ready'));
  assert.ok(renderYaml.includes('REQUIRE_POSTGRES'));

  const gitignore = fs.readFileSync('.gitignore', 'utf8');
  for (const pattern of ['.env', '.env.*', '*firebase-adminsdk*.json', 'serviceAccountKey*.json', 'data/']) {
    assert.ok(gitignore.includes(pattern), `Expected .gitignore to ignore ${pattern}`);
  }

  const envExample = fs.readFileSync('.env.example', 'utf8');
  assert.ok(envExample.includes('VITE_API_BASE_URL='));
  assert.ok(envExample.includes('DATABASE_URL='));
  assert.ok(envExample.includes('FIREBASE_SERVICE_ACCOUNT_JSON='));
  // Ensure no live secrets exist in .env.example
  assert.equal(envExample.includes('-----BEGIN PRIVATE KEY-----'), false);
});

test('Deployment 3: Backend readiness, health probes, CORS allowlist & X-Request-Id tracing', async () => {
  const health = await probe('/api/health');
  assert.equal(health.status, 200);
  assert.ok(health.headers['x-request-id']);

  const ready = await probe('/api/ready');
  assert.equal(ready.status, 200);

  const corsOk = await probe('/api/events', { origin: 'https://ieee-nmamit.vercel.app' });
  assert.equal(corsOk.status, 200);
  assert.equal(corsOk.headers['access-control-allow-origin'], 'https://ieee-nmamit.vercel.app');

  const corsBad = await probe('/api/events', { origin: 'https://untrusted.example.com' });
  assert.equal(corsBad.status, 403);

  // resolveApiUrl leaves /api/* clean when no VITE_API_BASE_URL is injected in local/proxy mode
  assert.equal(resolveApiUrl('/api/auth/me'), '/api/auth/me');
  assert.equal(resolveApiUrl('https://other.example.com/x'), 'https://other.example.com/x');
});
