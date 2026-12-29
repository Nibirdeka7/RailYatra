export interface DatabaseHealth {
  status: 'ok' | 'stub' | 'error';
  message: string;
}

/**
 * Stubbed database health check.
 * Replaced with Prisma 7 + `@prisma/adapter-pg@7` pool check in Prompt 2.
 */
export function checkDatabaseHealth(): Promise<DatabaseHealth> {
  return Promise.resolve({
    status: 'stub',
    message: 'Database pool not initialized yet (Prisma 7 setup pending)',
  });
}

/**
 * Stubbed database disconnect hook for graceful shutdown.
 */
export function disconnectDatabase(): Promise<void> {
  return Promise.resolve();
}
