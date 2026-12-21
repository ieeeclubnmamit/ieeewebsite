import crypto from 'crypto';
import { config } from '../config/env.js';

function sanitizeRequestId(raw) {
  const str = String(raw || '').trim();
  if (/^[a-zA-Z0-9_-]{8,64}$/.test(str)) {
    return str;
  }
  return crypto.randomUUID();
}

/**
 * Structured HTTP request logger.
 * Assigns an `X-Request-Id` header and emits JSON access logs in production
 * without recording Authorization headers, cookies, request bodies, or raw query strings.
 */
export function requestLoggerMiddleware(req, res, next) {
  const requestId = sanitizeRequestId(req.headers['x-request-id']);
  req.id = requestId;
  res.setHeader('X-Request-Id', requestId);

  if (config.isTest || (!config.isProduction && config.isLoadTest)) {
    return next();
  }

  const startHr = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startHr) / 1e6;
    const status = res.statusCode;
    const fullPath = (req.originalUrl || req.url || '').split('?')[0];
    // Skip healthy liveness probe noise in logs unless failing
    if (
      (fullPath === '/api/health' || fullPath === '/api/ready' || fullPath === '/health' || fullPath === '/ready') &&
      status < 400
    ) {
      return;
    }

    const entry = {
      timestamp: new Date().toISOString(),
      level: status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info',
      requestId,
      method: req.method,
      path: req.path || '/',
      status,
      durationMs: Math.round(durationMs * 10) / 10,
      uid: req.user?.uid || null,
    };

    if (config.isProduction) {
      console.log(JSON.stringify(entry));
    } else {
      console.log(`[HTTP] ${entry.method} ${entry.path} ${entry.status} (${entry.durationMs}ms)`);
    }
  });

  next();
}
