import express from 'express';
import https from 'https';
import dns from 'dns';
import net from 'net';
import { cacheService } from '../cache/cacheService.js';
import { passResolverLimiter } from '../middleware/rateLimiter.js';
import { requireAuth, requireVerifiedEmail } from '../middleware/authMiddleware.js';
import { config } from '../config/env.js';

const router = express.Router();

const ALLOWED_PASS_HOSTS = new Set(['enterpriseapi.ieee.org']);

function isPrivateOrReservedIp(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) return true;
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

function isAllowedPassUrl(urlString) {
  if (!urlString || typeof urlString !== 'string' || urlString.length > 512) return false;
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_PASS_HOSTS.has(host)) return false;
    return /^\/pkpass\/[a-zA-Z0-9_-]{4,128}$/.test(parsed.pathname);
  } catch {
    return false;
  }
}

function extractMemberNumberFromLocation(loc) {
  if (!loc || typeof loc !== 'string' || !loc.startsWith('https://pay.google.com/gp/v/save/')) {
    return null;
  }
  try {
    const jwtPart = loc.split('/save/')[1];
    const payloadB64 = jwtPart.split('.')[1];
    if (!payloadB64) return null;
    const normalizedB64 = payloadB64.replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(Buffer.from(normalizedB64, 'base64').toString());
    const objId = payload?.payload?.genericObjects?.[0]?.id || payload?.genericObjects?.[0]?.id || '';
    const match = String(objId).match(/\d{7,9}$/);
    return match ? match[0] : null;
  } catch {
    return null;
  }
}

/**
 * GET /api/resolve-ieee-pass
 * Protected IEEE pass resolver with strict SSRF allowlist, DNS IP validation, and rate limiting.
 */
router.get('/resolve-ieee-pass', requireAuth, requireVerifiedEmail, passResolverLimiter, async (req, res) => {
  const passUrl = req.query.url;
  if (!passUrl || typeof passUrl !== 'string') {
    return res.status(400).json({ success: false, status: 'unverified', error: 'Missing url query parameter.' });
  }

  if (!isAllowedPassUrl(passUrl)) {
    return res.status(400).json({
      success: false,
      status: 'unverified',
      error: 'Invalid or untrusted pass URL. Only official IEEE digital pass URLs are allowed.',
    });
  }

  const cacheKey = `pass:${passUrl}`;
  const cached = await cacheService.get(cacheKey);
  if (cached) {
    return res.json({ ...cached, fromCache: true });
  }

  try {
    const parsed = new URL(passUrl);
    const resolved = await dns.promises.lookup(parsed.hostname, { all: true });
    if (!resolved.length || resolved.some((r) => isPrivateOrReservedIp(r.address))) {
      return res.status(400).json({
        success: false,
        status: 'unverified',
        error: 'Pass host resolved to a forbidden network address.',
      });
    }
  } catch {
    return res.status(502).json({
      success: false,
      status: 'unverified',
      error: 'Unable to resolve IEEE pass verification host.',
    });
  }

  let settled = false;
  const finish = (statusCode, payload) => {
    if (settled || res.headersSent) return;
    settled = true;
    res.status(statusCode).json(payload);
  };

  try {
    const request = https.request(
      passUrl,
      {
        method: 'HEAD',
        headers: { 'User-Agent': 'curl/8.4.0' },
        timeout: 4000,
      },
      (response) => {
        if ((response.statusCode || 500) >= 400) {
          return finish(422, {
            success: false,
            status: 'unverified',
            error: `IEEE pass verification failed with upstream status ${response.statusCode}.`,
          });
        }

        const loc = response.headers.location || '';
        const memberNumber = extractMemberNumberFromLocation(loc);

        if (!memberNumber) {
          return finish(422, {
            success: false,
            status: 'unverified',
            error: 'Could not verify a valid IEEE Member ID from this digital pass.',
          });
        }

        const result = {
          success: true,
          passUrl,
          memberNumber,
          status: 'verified',
        };
        cacheService.set(cacheKey, result, config.cacheTtlSeconds.passResolver).catch(() => {});
        return finish(200, result);
      }
    );

    request.on('timeout', () => {
      request.destroy();
      return finish(504, {
        success: false,
        status: 'unverified',
        error: 'Upstream IEEE pass verification timed out.',
      });
    });

    request.on('error', () => {
      return finish(502, {
        success: false,
        status: 'unverified',
        error: 'Unable to reach IEEE pass verification service.',
      });
    });

    request.end();
  } catch {
    return finish(500, { success: false, status: 'unverified', error: 'Pass verification failed.' });
  }
});

export default router;
