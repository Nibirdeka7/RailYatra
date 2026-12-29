import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import {
  checkDatabaseHealth,
  disconnectDatabase,
  disconnectRedis,
  env,
  logger,
} from './config/index.js';
import { closeMcpHandler, mcpRouter } from './mcp/mcp.routes.js';
import { agentRouter, disconnectCheckpointer } from './modules/agent/index.js';
import { authRouter, evalTokenRouter } from './modules/auth/auth.routes.js';
import { bookingRouter } from './modules/booking/booking.routes.js';
import { catalogRouter } from './modules/catalog/catalog.routes.js';
import { inventoryRouter } from './modules/inventory/inventory.routes.js';
import { paymentRouter, paymentWebhookRouter } from './modules/payment/payment.routes.js';
import { searchRouter } from './modules/search/search.routes.js';
import {
  asyncHandler,
  correlationIdMiddleware,
  corsMiddleware,
  errorHandler,
  notFound,
  reqLogger,
} from './shared/index.js';

export function createApp(): express.Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(correlationIdMiddleware);
  app.use(corsMiddleware);
  app.use(cookieParser());
  app.use(reqLogger);

  // Raw-body webhook routes MUST be mounted before express.json() for HMAC signature checks.
  app.use('/api/payments', paymentWebhookRouter);

  app.use(express.json({ limit: '1mb' }));

  app.get(
    '/health',
    asyncHandler(async (_req, res) => {
      const db = await checkDatabaseHealth();
      const healthy = db.status === 'ok';

      res.status(healthy ? 200 : 503).json({
        success: healthy,
        service: 'rail-genie-backend',
        status: healthy ? 'ok' : 'degraded',
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
        checks: {
          database: db,
        },
      });
    }),
  );

  // Core domain routers
  app.use('/api/users', authRouter);
  app.use('/api/admins', catalogRouter);
  app.use('/api/search', searchRouter);
  app.use('/api/inventory', inventoryRouter);
  app.use('/api/bookings', bookingRouter);
  app.use('/api/payments', paymentRouter);

  // Top-level eval route (returns 404 unless ENABLE_EVAL_TOKEN_ROUTE=true and NODE_ENV!==production)
  app.use('/api/eval', evalTokenRouter);

  // Remote stateless MCP server (2026-07-28 spec, SDK v2)
  app.use('/mcp', mcpRouter);

  // Stateful conversational AI agent (LangGraph.js + AWS Bedrock) with SSE streaming
  app.use('/api/chat', agentRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

const app = createApp();
const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'HTTP server started');
});

let isShuttingDown = false;

function shutdown(signal: NodeJS.Signals): void {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info({ signal }, 'graceful shutdown initiated');

  const forceExitTimer = setTimeout(() => {
    logger.error('graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  server.close((closeErr) => {
    void (async () => {
      if (closeErr) {
        logger.error({ err: closeErr }, 'error while closing HTTP server');
      }

      try {
        await Promise.all([
          closeMcpHandler(),
          disconnectCheckpointer(),
          disconnectDatabase(),
          disconnectRedis(),
        ]);
        logger.info('HTTP server and dependencies closed cleanly');
        process.exit(closeErr ? 1 : 0);
      } catch (err) {
        logger.error({ err }, 'error while disconnecting dependencies');
        process.exit(1);
      }
    })();
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
