import { MemorySaver, type BaseCheckpointSaver } from '@langchain/langgraph';
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres';
import pg from 'pg';
import { env } from '../../../config/env.js';
import { logger } from '../../../config/logger.js';

const { Pool } = pg;

let checkpointPool: pg.Pool | null = null;
let checkpointerInstance: BaseCheckpointSaver | null = null;
let setupPromise: Promise<void> | null = null;
let testCheckpointerOverride: BaseCheckpointSaver | null = null;

export function setCheckpointerForTests(saver: BaseCheckpointSaver | null): void {
  testCheckpointerOverride = saver;
}

/**
 * Returns the durable `PostgresSaver` in schema `"langgraph"` (or `MemorySaver` in unit tests).
 */
export function getCheckpointer(): BaseCheckpointSaver {
  if (testCheckpointerOverride) {
    return testCheckpointerOverride;
  }
  if (checkpointerInstance) {
    return checkpointerInstance;
  }

  if (env.NODE_ENV === 'test') {
    checkpointerInstance = new MemorySaver();
    return checkpointerInstance;
  }

  const connectionString = env.DIRECT_DATABASE_URL || env.DATABASE_URL;
  checkpointPool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  checkpointerInstance = new PostgresSaver(checkpointPool, undefined, { schema: 'langgraph' });
  return checkpointerInstance;
}

/**
 * Idempotently creates the `langgraph` schema and checkpoint tables.
 * Safe against concurrent cold starts via a shared in-flight promise.
 */
export async function ensureCheckpointerSetup(): Promise<BaseCheckpointSaver> {
  const saver = getCheckpointer();
  if (!(saver instanceof PostgresSaver)) {
    return saver;
  }

  if (!setupPromise) {
    setupPromise = saver
      .setup()
      .then(() => {
        logger.info({ schema: 'langgraph' }, 'LangGraph PostgresSaver initialized');
      })
      .catch((err: unknown) => {
        setupPromise = null;
        throw err;
      });
  }

  await setupPromise;
  return saver;
}

export async function disconnectCheckpointer(): Promise<void> {
  setupPromise = null;
  checkpointerInstance = null;
  if (checkpointPool) {
    const poolToClose = checkpointPool;
    checkpointPool = null;
    await poolToClose.end();
  }
}
