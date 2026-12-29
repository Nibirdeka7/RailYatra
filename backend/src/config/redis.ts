import { Redis } from 'ioredis';
import { env } from './env.js';
import { logger } from './logger.js';

export interface RedisConfig {
  enabled: boolean;
  url: string | undefined;
}

export const redisConfig: RedisConfig = {
  enabled: Boolean(env.REDIS_URL),
  url: env.REDIS_URL,
};

let client: Redis | null = null;
let connectAttempted = false;

/**
 * Returns the optional Redis client singleton when `REDIS_URL` is configured.
 * Returns `null` seamlessly when Redis is disabled or unavailable.
 */
export function getRedisClient(): Redis | null {
  if (!env.REDIS_URL) {
    return null;
  }

  if (client) {
    return client;
  }

  const instance = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    retryStrategy(times) {
      if (times > 5) {
        return null;
      }
      return Math.min(times * 200, 2000);
    },
  });

  instance.on('error', (err) => {
    logger.warn({ err: err.message }, 'redis client error');
  });

  instance.on('ready', () => {
    logger.info('redis client connected');
  });

  client = instance;
  return client;
}

export async function ensureRedisConnected(): Promise<Redis | null> {
  const redis = getRedisClient();
  if (!redis) {
    return null;
  }

  if (redis.status === 'ready') {
    return redis;
  }

  if (!connectAttempted || redis.status === 'wait') {
    connectAttempted = true;
    try {
      await redis.connect();
      return redis;
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'redis connection failed; falling back to Postgres / in-memory',
      );
      return null;
    }
  }

  return null;
}

export async function redisGet(key: string): Promise<string | null> {
  const redis = await ensureRedisConnected();
  if (!redis) {
    return null;
  }
  try {
    return await redis.get(key);
  } catch (err) {
    logger.warn({ key, err: err instanceof Error ? err.message : String(err) }, 'redis GET failed');
    return null;
  }
}

export async function redisSet(key: string, value: string, ttlSeconds: number): Promise<boolean> {
  const redis = await ensureRedisConnected();
  if (!redis) {
    return false;
  }
  try {
    await redis.set(key, value, 'EX', ttlSeconds);
    return true;
  } catch (err) {
    logger.warn({ key, err: err instanceof Error ? err.message : String(err) }, 'redis SET failed');
    return false;
  }
}

export async function redisDel(...keys: string[]): Promise<boolean> {
  if (keys.length === 0) {
    return false;
  }
  const redis = await ensureRedisConnected();
  if (!redis) {
    return false;
  }
  try {
    await redis.del(...keys);
    return true;
  } catch (err) {
    logger.warn({ keys, err: err instanceof Error ? err.message : String(err) }, 'redis DEL failed');
    return false;
  }
}

export async function redisIncrWithExpiry(key: string, ttlSeconds: number): Promise<number | null> {
  const redis = await ensureRedisConnected();
  if (!redis) {
    return null;
  }
  try {
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, ttlSeconds);
    }
    return count;
  } catch (err) {
    logger.warn({ key, err: err instanceof Error ? err.message : String(err) }, 'redis INCR failed');
    return null;
  }
}

export async function disconnectRedis(): Promise<void> {
  if (!client) {
    return;
  }

  const instance = client;
  client = null;
  connectAttempted = false;

  try {
    if (instance.status === 'ready' || instance.status === 'connect') {
      await instance.quit();
    } else {
      instance.disconnect();
    }
  } catch {
    instance.disconnect();
  }
}
