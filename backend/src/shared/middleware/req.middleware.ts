import type { RequestHandler } from 'express';
import { logger } from '../../config/logger.js';

export const reqLogger: RequestHandler = (req, res, next) => {
  const log = req.log ?? logger.child({ correlationId: req.correlationId });
  const start = process.hrtime.bigint();

  log.debug(
    {
      method: req.method,
      path: req.originalUrl,
    },
    'incoming request',
  );

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
    const logPayload = {
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs: Number(durationMs.toFixed(2)),
      ...(req.user ? { userId: req.user.id, authType: req.user.authType } : {}),
    };

    if (res.statusCode >= 500) {
      log.error(logPayload, 'request completed');
    } else if (res.statusCode >= 400) {
      log.warn(logPayload, 'request completed');
    } else {
      log.info(logPayload, 'request completed');
    }
  });

  next();
};
