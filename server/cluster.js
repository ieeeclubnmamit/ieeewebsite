import cluster from 'cluster';
import os from 'os';
import { startServer } from './index.js';

/**
 * Cluster Controller
 * Spawns worker processes across CPU cores for maximum concurrency.
 * Supports scaling from 50-100 to 1,000+ concurrent requests.
 */
const numCPUs = Math.max(1, parseInt(process.env.BACKEND_WORKERS || String(os.cpus().length), 10) || os.cpus().length);

if (cluster.isPrimary) {
  console.log(`[Primary ${process.pid}] Launching IEEE cluster with ${numCPUs} workers...`);

  const workerEnv = {
    CLUSTER_MODE: 'true',
    BACKEND_WORKERS: String(numCPUs),
  };

  let shuttingDown = false;
  const recentRestarts = [];

  for (let i = 0; i < numCPUs; i++) {
    cluster.fork(workerEnv);
  }

  cluster.on('exit', (worker, code, signal) => {
    if (shuttingDown) return;
    const now = Date.now();
    // Keep restart timestamps in last 10 seconds to prevent fork-bomb loops
    while (recentRestarts.length > 0 && now - recentRestarts[0] > 10000) {
      recentRestarts.shift();
    }
    recentRestarts.push(now);

    if (recentRestarts.length > numCPUs * 3) {
      console.error('[Primary] Too many worker crashes in 10s. Halting respawn to prevent crash loop.');
      return;
    }

    console.warn(`[Primary] Worker ${worker.process.pid} died (${signal || code}). Restarting replacement in 500ms...`);
    setTimeout(() => {
      if (!shuttingDown) cluster.fork(workerEnv);
    }, 500);
  });

  const gracefulShutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Primary] Received ${signal}. Shutting down all workers...`);
    for (const id in cluster.workers) {
      cluster.workers[id]?.kill(signal);
    }
    setTimeout(() => process.exit(0), 10500).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
} else {
  // Worker process
  startServer().catch(() => {
    process.exit(1);
  });
}
