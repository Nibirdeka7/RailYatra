import { env } from './env.js';

export interface RedisConfig {
  enabled: boolean;
  url: string | undefined;
}

export const redisConfig: RedisConfig = {
  enabled: Boolean(env.REDIS_URL),
  url: env.REDIS_URL,
};

/**
 * Stubbed Redis disconnect hook for graceful shutdown.
 */
export function disconnectRedis(): Promise<void> {
  return Promise.resolve();
}
