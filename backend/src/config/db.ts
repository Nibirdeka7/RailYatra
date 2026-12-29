import { pool, prisma } from '../db/prisma.js';

export interface DatabaseHealth {
  status: 'ok' | 'error';
  message: string;
}

export async function checkDatabaseHealth(): Promise<DatabaseHealth> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return {
      status: 'ok',
      message: 'PostgreSQL connection healthy',
    };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Database connectivity check failed',
    };
  }
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
  await pool.end();
}
