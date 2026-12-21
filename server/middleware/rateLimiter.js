import rateLimit from 'express-rate-limit';
import { config } from '../config/env.js';

function getLimit(baseMax) {
  return !config.isProduction && process.env.LOAD_TEST === 'true' ? 500000 : baseMax;
}

/**
 * Strict Rate Limiter for Authentication / Session Endpoints
 */
export const authLimiter = rateLimit({
  windowMs: config.rateLimits.authWindowMs, // 15 minutes
  max: () => getLimit(config.rateLimits.authMax),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many authentication attempts from this IP. Please try again after 15 minutes.',
  },
  skipSuccessfulRequests: false,
});

/**
 * Rate Limiter for Mutating User Endpoints (Registrations, Profile Updates)
 */
export const writeLimiter = rateLimit({
  windowMs: config.rateLimits.writeWindowMs, // 15 minutes
  max: () => getLimit(config.rateLimits.writeMax),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many write requests. Please try again later.',
  },
});

/**
 * Rate Limiter for Public & Authenticated API Endpoints
 */
export const apiLimiter = rateLimit({
  windowMs: config.rateLimits.apiWindowMs, // 1 minute
  max: () => getLimit(config.rateLimits.apiMax),
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path === '/health' || req.path === '/ready',
  message: {
    success: false,
    error: 'Too many API requests. Please slow down.',
  },
});

/**
 * Rate Limiter for IEEE Pass Resolution
 */
export const passResolverLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: () => getLimit(config.rateLimits.passMax),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Pass resolution rate limit reached. Please wait a moment before trying again.',
  },
});
