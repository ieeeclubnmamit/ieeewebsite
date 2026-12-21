import helmet from 'helmet';
import cors from 'cors';
import { config } from '../config/env.js';

const cspDirectives = {
  defaultSrc: ["'self'"],
  baseUri: ["'self'"],
  formAction: ["'self'"],
  frameAncestors: ["'none'"],
  objectSrc: ["'none'"],
  scriptSrc: [
    "'self'",
    'https://apis.google.com',
    'https://*.firebaseapp.com',
    'https://*.web.app',
    'https://www.gstatic.com',
  ],
  connectSrc: [
    "'self'",
    'https://*.firebaseio.com',
    'https://*.firebaseapp.com',
    'https://*.web.app',
    'https://*.googleapis.com',
    'https://firestore.googleapis.com',
    'https://identitytoolkit.googleapis.com',
    'https://securetoken.googleapis.com',
    'https://firebasestorage.googleapis.com',
    'https://*.firebasestorage.app',
    'https://apis.google.com',
    'https://accounts.google.com',
  ],
  frameSrc: [
    "'self'",
    'https://*.firebaseapp.com',
    'https://*.web.app',
    'https://accounts.google.com',
  ],
  imgSrc: [
    "'self'",
    'data:',
    'blob:',
    'https://images.unsplash.com',
    'https://*.googleusercontent.com',
    'https://*.firebasestorage.app',
    'https://firebasestorage.googleapis.com',
  ],
  styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
  upgradeInsecureRequests: config.forceHttps ? [] : null,
};

export function createHelmetMiddleware(forceHttps = config.forceHttps) {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        ...cspDirectives,
        upgradeInsecureRequests: forceHttps ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    frameguard: { action: 'deny' },
    hsts: forceHttps
      ? {
          maxAge: 31536000, // 1 year
          includeSubDomains: true,
          preload: true,
        }
      : false,
  });
}

export const helmetMiddleware = createHelmetMiddleware();

function extractAllowedHosts() {
  const hosts = new Set(config.allowedHosts);
  for (const origin of config.corsOrigins) {
    try {
      hosts.add(new URL(origin).host.toLowerCase());
    } catch {
      // ignore invalid URL
    }
  }
  return hosts;
}

export function isSecureRequest(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return Boolean(req.secure || proto === 'https');
}

/**
 * Enforces HTTPS in production (or when FORCE_HTTPS=true).
 * Exempts internal liveness/readiness probes on /api/health and /api/ready.
 */
export function enforceHttpsMiddleware(req, res, next) {
  if (!config.forceHttps) return next();
  if (req.path === '/api/health' || req.path === '/api/ready') return next();
  if (isSecureRequest(req)) return next();

  const rawHost = String(req.headers.host || '').trim().toLowerCase();
  const allowedHosts = extractAllowedHosts();
  const safeHost = allowedHosts.size > 0
    ? (allowedHosts.has(rawHost) ? rawHost : Array.from(allowedHosts)[0])
    : rawHost.replace(/[^a-z0-9.:-]/g, '');

  if (req.method === 'GET' || req.method === 'HEAD') {
    if (!safeHost) {
      return res.status(403).json({ success: false, error: 'HTTPS is required.' });
    }
    return res.redirect(301, `https://${safeHost}${req.originalUrl}`);
  }

  return res.status(403).json({
    success: false,
    error: 'HTTPS is required for this endpoint.',
  });
}

export function isOriginAllowed(origin) {
  if (!origin) return false;
  const normalized = String(origin).trim().replace(/\/+$/, '');
  return config.corsOrigins.includes(normalized);
}

export const corsMiddleware = cors({
  origin: (origin, callback) => {
    // Non-browser or same-origin requests without Origin header do not receive CORS allow headers
    if (!origin) {
      return callback(null, false);
    }
    if (isOriginAllowed(origin)) {
      return callback(null, true);
    }
    const err = new Error('CORS policy: Access denied for this origin.');
    err.status = 403;
    return callback(err);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Requested-With', 'X-Request-Id'],
  exposedHeaders: ['X-Request-Id'],
  maxAge: 600,
});

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Origin Protection for state-changing API requests.
 * Rejects cross-origin state-changing requests from disallowed Origins.
 */
export function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();

  const origin = req.headers.origin;
  if (origin) {
    const reqHost = String(req.headers.host || '').trim().toLowerCase();
    let sameHost = false;
    try {
      const parsedOrigin = new URL(origin);
      sameHost = Boolean(reqHost && parsedOrigin.host.toLowerCase() === reqHost);
    } catch {
      sameHost = false;
    }
    if (!sameHost && !isOriginAllowed(origin)) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Invalid request origin.',
      });
    }
  }

  return next();
}

/**
 * Request Timeout Middleware
 * Automatically terminates requests that exceed 10 seconds to protect event loop under load
 */
export function timeoutMiddleware(timeoutMs = 10000) {
  return (req, res, next) => {
    req.timedOut = false;
    const controller = new AbortController();
    req.abortController = controller;

    const timer = setTimeout(() => {
      req.timedOut = true;
      controller.abort();
      if (!res.headersSent) {
        res.status(504).json({
          success: false,
          error: 'Gateway Timeout: The request took too long to process. Please retry.',
        });
      }
    }, timeoutMs);

    res.on('finish', () => clearTimeout(timer));
    res.on('close', () => clearTimeout(timer));
    next();
  };
}
