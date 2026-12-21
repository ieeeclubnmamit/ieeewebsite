import express from 'express';
import { checkDatabaseReady } from '../db/index.js';

const router = express.Router();

/**
 * GET /api/health
 * Minimal public liveness probe (does not expose PID, memory, host OS, or DB pool internals).
 */
router.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
  });
});

/**
 * GET /api/ready
 * Readiness probe — verifies active database connectivity without exposing internal error messages.
 */
router.get('/ready', async (_req, res) => {
  const dbStatus = await checkDatabaseReady();
  if (dbStatus.ready) {
    return res.status(200).json({
      status: 'ready',
      timestamp: new Date().toISOString(),
    });
  }
  return res.status(503).json({
    status: 'unavailable',
    timestamp: new Date().toISOString(),
  });
});

export default router;
