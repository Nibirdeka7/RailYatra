import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import { logger } from '../config/logger.js';

export const CORRELATION_ID_HEADER = 'x-correlation-id';

const SAFE_CORRELATION_ID_PATTERN = /^[a-zA-Z0-9._-]{1,128}$/;

export function resolveCorrelationId(headerValue: string | string[] | undefined): string {
  const candidate = Array.isArray(headerValue) ? headerValue[0] : headerValue;

  if (candidate && SAFE_CORRELATION_ID_PATTERN.test(candidate.trim())) {
    return candidate.trim();
  }

  return randomUUID();
}

export const correlationIdMiddleware: RequestHandler = (req, res, next) => {
  const correlationId = resolveCorrelationId(req.headers[CORRELATION_ID_HEADER]);
  req.correlationId = correlationId;
  req.log = logger.child({ correlationId });
  res.setHeader(CORRELATION_ID_HEADER, correlationId);
  next();
};
