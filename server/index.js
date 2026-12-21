import os from 'os';
process.env.UV_THREADPOOL_SIZE = process.env.UV_THREADPOOL_SIZE || '64';
import express from 'express';
import compression from 'compression';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import { config, validateProductionConfig } from './config/env.js';
import cookieParser from 'cookie-parser';
import {
  helmetMiddleware,
  corsMiddleware,
  enforceHttpsMiddleware,
  csrfProtection,
  timeoutMiddleware,
} from './middleware/security.js';
import { apiLimiter } from './middleware/rateLimiter.js';
import { requestLoggerMiddleware } from './middleware/logging.js';
import { errorHandler } from './middleware/errorHandler.js';
import { initDatabase, closeDatabase } from './db/index.js';
import { cacheService } from './cache/cacheService.js';

import authRoutes from './routes/authRoutes.js';
import profileRoutes from './routes/profileRoutes.js';
import dataRoutes from './routes/dataRoutes.js';
import passRoutes from './routes/passRoutes.js';
import healthRoutes from './routes/healthRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import coordinatorRoutes from './routes/coordinatorRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.join(__dirname, '../dist');

const app = express();

app.disable('x-powered-by');
// Trust reverse proxy (needed for accurate rate limiting, HTTPS detection, and IP resolution behind Render/Vercel/Cloudflare)
app.set('trust proxy', config.trustProxy);

// ─── 1. Security, Logging & Performance Middleware ─────────────────
app.use(enforceHttpsMiddleware);
app.use(requestLoggerMiddleware);
app.use(helmetMiddleware);
app.use(corsMiddleware);
app.use(cookieParser());

// Gzip Compression: level 4 delivers near-identical byte savings at ~2x lower CPU overhead under high concurrency
app.use(
  compression({
    level: 4,
    threshold: 1024, // Only compress responses above 1KB
    filter: (req, res) => {
      if (req.headers['x-no-compression']) return false;
      return compression.filter(req, res);
    },
  })
);

// Payload size limits to protect against memory exhaustion DOS
app.use(express.json({ limit: '256kb' }));
app.use(express.urlencoded({ extended: true, limit: '256kb' }));

// Request Timeout Protection (10 seconds)
app.use(timeoutMiddleware(10000));

// ─── 2. API Routes ─────────────────────────────────────────────────
// Apply general API rate limiter & CSRF/Origin checks BEFORE API routes
app.use('/api', apiLimiter);
app.use('/api', csrfProtection);

app.use('/api', healthRoutes);
app.use('/api', passRoutes);
app.use('/api', dataRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/coordinator', coordinatorRoutes);
app.use('/api/admin', adminRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ success: false, error: 'API endpoint not found.' });
});

// ─── 3. Static Asset Serving with Aggressive Caching ───────────────
if (fs.existsSync(DIST_DIR)) {
  // Hashed static assets in assets/ can be safely cached for 1 year
  app.use(
    '/assets',
    express.static(path.join(DIST_DIR, 'assets'), {
      maxAge: '1y',
      immutable: true,
      etag: true,
    })
  );

  // Other public static files
  app.use(
    express.static(DIST_DIR, {
      maxAge: '1d',
      etag: true,
    })
  );

  // SPA fallback for HTML5 History routing
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) {
      return next();
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

// ─── 4. Centralized Error Handling ─────────────────────────────────
app.use(errorHandler);

// ─── 5. Server Initialization & Graceful Shutdown ──────────────────
let server;
export async function startServer(port = config.port, { exitOnFailure = true } = {}) {
  try {
    validateProductionConfig();
    await initDatabase();
  } catch (err) {
    console.error('[IEEE Server] Fatal startup failure (database/config unavailable):', err?.code || 'STARTUP_ERROR');
    await closeDatabase().catch(() => {});
    if (exitOnFailure) {
      process.exit(1);
    }
    throw err;
  }

  server = app.listen(port, '0.0.0.0', 2048, () => {
    console.log(`[IEEE Server] High-concurrency production server running on port ${port} (PID: ${process.pid})`);
  });

  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  // Graceful shutdown handling
  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[IEEE Server] Received ${signal}. Commencing graceful drain...`);
    if (server) {
      server.close(async () => {
        await Promise.allSettled([closeDatabase(), cacheService.close()]);
        console.log('[IEEE Server] Closed all pending connections cleanly. Exiting process.');
        process.exit(0);
      });
      // Immediately close idle HTTP keep-alive sockets so cloud restarts complete quickly
      server.closeIdleConnections?.();

      // Force exit after 10s if active requests refuse to finish
      setTimeout(() => {
        console.error('[IEEE Server] Forceful shutdown triggered after timeout.');
        server.closeAllConnections?.();
        process.exit(1);
      }, 10000).unref();
    } else {
      process.exit(0);
    }
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => {
    console.error('[IEEE Server] Unhandled promise rejection:', reason?.code || 'UNHANDLED_REJECTION');
  });
  process.on('uncaughtException', (err) => {
    console.error('[IEEE Server] Uncaught exception:', err?.code || 'UNCAUGHT_EXCEPTION');
    shutdown('UNCAUGHT_EXCEPTION');
  });

  return server;
}

// Auto-start if executed directly: node server/index.js
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startServer().catch(() => {
    process.exit(1);
  });
}

export default app;
