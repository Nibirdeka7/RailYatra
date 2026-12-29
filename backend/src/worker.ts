import { disconnectDatabase, disconnectRedis, env, logger } from './config/index.js';

let isShuttingDown = false;
let intervalHandle: NodeJS.Timeout | undefined;

function runWorkerTick(): void {
  if (isShuttingDown) {
    return;
  }

  // Background jobs (SELECT ... FOR UPDATE SKIP LOCKED) and booking hold expiry sweep
  // will be implemented once Prisma 7 is initialized in Prompt 2+.
  logger.debug('worker heartbeat tick (stub)');
}

function startWorker(): void {
  logger.info(
    {
      env: env.NODE_ENV,
      expiryCheckIntervalMs: env.BOOKING_EXPIRY_CHECK_INTERVAL_MS,
      bookingTtlSeconds: env.BOOKING_TTL_SECONDS,
    },
    'background worker started (stub)',
  );

  runWorkerTick();
  intervalHandle = setInterval(runWorkerTick, env.BOOKING_EXPIRY_CHECK_INTERVAL_MS);
}

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info({ signal }, 'worker graceful shutdown initiated');

  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = undefined;
  }

  try {
    await Promise.all([disconnectDatabase(), disconnectRedis()]);
    logger.info('worker stopped cleanly');
    process.exit(0);
  } catch (err) {
    logger.error({ err }, 'error while stopping worker');
    process.exit(1);
  }
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

startWorker();
