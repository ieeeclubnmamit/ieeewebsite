import dotenv from 'dotenv';
dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'production';
const isProduction = nodeEnv === 'production';
const isTest = nodeEnv === 'test';

const parsedPort = parseInt(process.env.PORT || '5000', 10);
// Never allow LOAD_TEST bypass in production
const isLoadTest = !isProduction && process.env.LOAD_TEST === 'true';

const defaultDevOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:5000'];
const rawCors = (process.env.CORS_ORIGIN || '').trim();
const corsOrigins = rawCors
  ? rawCors
      .split(',')
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter((o) => o && o !== '*')
  : isProduction
  ? []
  : defaultDevOrigins;

if (isProduction && rawCors === '*') {
  console.error('[Security Error] Wildcard CORS_ORIGIN="*" is forbidden in production. Explicit domain allowlist required.');
}

const firebaseProjectId = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();

function parseSet(raw, { lowercase = false } = {}) {
  return new Set(
    (raw || '')
      .split(',')
      .map((v) => (lowercase ? v.trim().toLowerCase() : v.trim()))
      .filter(Boolean)
  );
}

const adminEmails = parseSet(process.env.ADMIN_EMAILS, { lowercase: true });
const adminUids = parseSet(process.env.ADMIN_UIDS);
const coordinatorEmails = parseSet(process.env.COORDINATOR_EMAILS, { lowercase: true });
const coordinatorUids = parseSet(process.env.COORDINATOR_UIDS);

const hasDatabaseUrl = Boolean((process.env.DATABASE_URL || '').trim());
const hasPgDiscrete = Boolean((process.env.PGHOST || '').trim() && (process.env.PGDATABASE || '').trim());
const requirePostgres = isProduction && !isTest ? true : process.env.REQUIRE_POSTGRES === 'true';

if (isProduction && !isTest && process.env.REQUIRE_POSTGRES === 'false') {
  console.error('[Security Error] REQUIRE_POSTGRES=false is forbidden in production. PostgreSQL is mandatory.');
}
if (isProduction && !isTest && process.env.USE_MEMORY_DB === 'true') {
  console.error('[Security Error] USE_MEMORY_DB=true is forbidden in production. JSON fallback is disabled.');
}

const parsedTrustProxy = parseInt(process.env.TRUST_PROXY || '1', 10);

export const config = {
  port: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 5000,
  nodeEnv,
  isProduction,
  isTest,
  isLoadTest,
  trustProxy: Number.isFinite(parsedTrustProxy) && parsedTrustProxy >= 0 ? parsedTrustProxy : 1,
  forceHttps: isProduction ? process.env.FORCE_HTTPS !== 'false' : process.env.FORCE_HTTPS === 'true',
  requirePostgres,
  hasPostgresConfig: hasDatabaseUrl || hasPgDiscrete,
  db: {
    connectTimeoutMs: Math.max(1000, parseInt(process.env.DB_CONNECT_TIMEOUT_MS || '5000', 10) || 5000),
    idleTimeoutMs: Math.max(5000, parseInt(process.env.DB_IDLE_TIMEOUT_MS || '30000', 10) || 30000),
    statementTimeoutMs: Math.max(1000, parseInt(process.env.DB_STATEMENT_TIMEOUT_MS || '10000', 10) || 10000),
    lockTimeoutMs: Math.max(500, parseInt(process.env.DB_LOCK_TIMEOUT_MS || '5000', 10) || 5000),
    queryTimeoutMs: Math.max(1000, parseInt(process.env.DB_QUERY_TIMEOUT_MS || '10000', 10) || 10000),
  },
  firebaseProjectId,
  checkFirebaseRevoked: process.env.CHECK_FIREBASE_REVOKED !== 'false',
  adminEmails,
  adminUids,
  coordinatorEmails,
  coordinatorUids,
  redisUrl: process.env.REDIS_URL || null,
  corsOrigins,
  allowedHosts: new Set(
    (process.env.ALLOWED_HOSTS || '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
  ),
  cacheTtlSeconds: {
    events: 300,
    team: 600,
    stats: 300,
    passResolver: 3600,
    profile: 120,
  },
  rateLimits: {
    authWindowMs: 15 * 60 * 1000, // 15 minutes
    authMax: isLoadTest ? 500000 : 20,
    apiWindowMs: 60 * 1000, // 1 minute
    apiMax: isLoadTest ? 500000 : 300,
    writeWindowMs: 15 * 60 * 1000, // 15 minutes
    writeMax: isLoadTest ? 500000 : 25,
    passMax: isLoadTest ? 500000 : 20,
  },
};

export function validateProductionConfig() {
  if (!config.isProduction || config.isTest) return;
  if (process.env.REQUIRE_POSTGRES === 'false') {
    throw new Error('[Database Fatal] REQUIRE_POSTGRES=false is not allowed in production.');
  }
  if (process.env.USE_MEMORY_DB === 'true') {
    throw new Error('[Database Fatal] USE_MEMORY_DB=true is not allowed in production.');
  }
  const missing = [];
  if (!config.firebaseProjectId) missing.push('FIREBASE_PROJECT_ID');
  if (config.corsOrigins.length === 0) missing.push('CORS_ORIGIN (explicit origin allowlist, not "*")');
  if (!config.hasPostgresConfig) missing.push('DATABASE_URL (or PGHOST + PGDATABASE)');
  if (missing.length > 0) {
    throw new Error(`[Security Fatal] Missing required production configuration: ${missing.join(', ')}`);
  }
}
