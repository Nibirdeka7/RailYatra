import type { RequestHandler } from 'express';
import { logger } from '../../config/logger.js';

export const reqLogger: RequestHandler = (req, res, next) => {
  const start = process.hrtime.bigint();

  logger.debug(
    {
      correlationId: req.correlationId,
      method: req.method,
      path: req.originalUrl,
    },
    'incoming request',
  );

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
    const logPayload = {
      correlationId: req.correlationId,
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs: Number(durationMs.toFixed(2)),
    };

    if (res.statusCode >= 500) {
      logger.error(logPayload, 'request completed');
    } else if (res.statusCode >= 400) {
      logger.warn(logPayload, 'request completed');
    } else {
      logger.info(logPayload, 'request completed');
    }
  });

  next();
};
