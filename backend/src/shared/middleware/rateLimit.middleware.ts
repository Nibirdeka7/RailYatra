import { randomUUID } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import { logger } from '../../config/logger.js';
import { ensureRedisConnected } from '../../config/redis.js';
import { ERROR_CODES, TooManyRequestsError } from '../errors.js';

export interface RateLimitOptions {
  max: number;
  windowMs: number;
  keyPrefix?: string;
}

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetTime: number;
  retryAfter: number;
}

// In-memory sliding-window buckets used when REDIS_URL is omitted (single-instance dev/test).
const memoryBuckets = new Map<string, number[]>();

export function resetInMemoryRateLimits(): void {
  memoryBuckets.clear();
}

function checkMemoryRateLimit(key: string, maxRequests: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const windowStart = now - windowMs;
  const existing = memoryBuckets.get(key) ?? [];
  const active = existing.filter((ts) => ts > windowStart);
  active.push(now);
  memoryBuckets.set(key, active);

  // Opportunistic pruning if map grows large
  if (memoryBuckets.size > 10_000) {
    for (const [bucketKey, timestamps] of memoryBuckets.entries()) {
      const stillValid = timestamps.filter((ts) => ts > windowStart);
      if (stillValid.length === 0) {
        memoryBuckets.delete(bucketKey);
      } else {
        memoryBuckets.set(bucketKey, stillValid);
      }
    }
  }

  if (active.length > maxRequests) {
    const oldest = active[0] ?? now;
    const resetTime = oldest + windowMs;
    const retryAfter = Math.max(1, Math.ceil((resetTime - now) / 1000));
    return { allowed: false, remaining: 0, resetTime, retryAfter };
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - active.length),
    resetTime: now + windowMs,
    retryAfter: 0,
  };
}

async function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): Promise<RateLimitResult> {
  const redis = await ensureRedisConnected();
  if (!redis) {
    return checkMemoryRateLimit(key, maxRequests, windowMs);
  }

  const now = Date.now();
  const windowStart = now - windowMs;
  const ttlSec = Math.max(1, Math.ceil(windowMs / 1000));

  try {
    const pipeline = redis.pipeline();
    pipeline.zremrangebyscore(key, 0, windowStart);
    pipeline.zadd(key, now, `${now}-${randomUUID()}`);
    pipeline.zcard(key);
    pipeline.expire(key, ttlSec);

    const results = await pipeline.exec();
    const countEntry = results?.[2];
    const requestCount = typeof countEntry?.[1] === 'number' ? countEntry[1] : 1;

    if (requestCount > maxRequests) {
      const oldest = await redis.zrange(key, 0, 0, 'WITHSCORES');
      const oldestScore = oldest[1] ? Number(oldest[1]) : now;
      const resetTime = oldestScore + windowMs;
      const retryAfter = Math.max(1, Math.ceil((resetTime - now) / 1000));
      return { allowed: false, remaining: 0, resetTime, retryAfter };
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - requestCount),
      resetTime: now + windowMs,
      retryAfter: 0,
    };
  } catch (err) {
    logger.warn(
      { key, err: err instanceof Error ? err.message : String(err) },
      'redis rate limiter error; falling back to in-memory limiter',
    );
    return checkMemoryRateLimit(key, maxRequests, windowMs);
  }
}

function applyHeaders(res: Response, max: number, result: RateLimitResult): void {
  res.setHeader('X-RateLimit-Limit', String(max));
  res.setHeader('X-RateLimit-Remaining', String(result.remaining));
  res.setHeader('X-RateLimit-Reset', new Date(result.resetTime).toISOString());
  if (!result.allowed) {
    res.setHeader('Retry-After', String(result.retryAfter));
  }
}

function getClientIp(req: Request): string {
  return req.ip ?? req.socket.remoteAddress ?? 'unknown';
}

function getRouteIdentifier(req: Request): string {
  const mcpNameHeader = req.headers['mcp-name'];
  const mcpName = Array.isArray(mcpNameHeader) ? mcpNameHeader[0] : mcpNameHeader;
  if (mcpName && mcpName.trim().length > 0) {
    return `mcp:${mcpName.trim()}`;
  }

  const rawRoutePath =
    typeof req.route === 'object' && req.route !== null && 'path' in req.route
      ? (req.route as { path?: unknown }).path
      : undefined;
  const routePath = typeof rawRoutePath === 'string' ? rawRoutePath : req.path;

  return `${req.method}:${req.baseUrl}${routePath}`;
}

/**
 * IP-keyed rate limiter for public endpoints (auth, search, autocomplete).
 */
export function ipRateLimit(options: RateLimitOptions): RequestHandler {
  const prefix = options.keyPrefix ?? 'ip';

  return (req, res, next) => {
    void (async () => {
      const ip = getClientIp(req);
      const routeId = getRouteIdentifier(req);
      const key = `ratelimit:${prefix}:${routeId}:${ip}`;

      const result = await checkRateLimit(key, options.max, options.windowMs);
      applyHeaders(res, options.max, result);

      if (!result.allowed) {
        (req.log ?? logger).warn({ ip, routeId }, 'ip rate limit exceeded');
        next(
          new TooManyRequestsError(
            `Too many requests. Please try again in ${result.retryAfter} seconds.`,
            result.retryAfter,
            ERROR_CODES.RATE_LIMITED,
          ),
        );
        return;
      }

      next();
    })().catch(next);
  };
}

/**
 * Authenticated rate limiter keyed by `(userId, routeOrMcpName)`.
 * Fixes the legacy api-gateway trap of keying authenticated booking routes by `req.ip`.
 */
export function userRouteRateLimit(options: RateLimitOptions): RequestHandler {
  const prefix = options.keyPrefix ?? 'user-route';

  return (req, res, next) => {
    void (async () => {
      const routeId = getRouteIdentifier(req);
      const userId = req.user?.id;
      const actorKey = userId ? `user:${userId}` : `ip:${getClientIp(req)}`;
      const key = `ratelimit:${prefix}:${actorKey}:${routeId}`;

      const result = await checkRateLimit(key, options.max, options.windowMs);
      applyHeaders(res, options.max, result);

      if (!result.allowed) {
        (req.log ?? logger).warn({ userId, routeId }, 'user route rate limit exceeded');
        next(
          new TooManyRequestsError(
            `Too many requests. Please try again in ${result.retryAfter} seconds.`,
            result.retryAfter,
            ERROR_CODES.RATE_LIMITED,
          ),
        );
        return;
      }

      next();
    })().catch(next);
  };
}
