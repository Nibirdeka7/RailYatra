import type { ErrorRequestHandler } from 'express';
import { logger } from '../../config/logger.js';
import { AppError, ERROR_CODES, TooManyRequestsError } from '../errors.js';
import { sanitizeForLog } from '../sanitizer.js';
import { isProduction } from '../utils.js';

interface ErrorResponseBody {
  success: false;
  error: string;
  message: string;
  correlationId?: string;
  details?: unknown;
}

function isJsonSyntaxError(err: unknown): err is SyntaxError & { status: number } {
  return (
    err instanceof SyntaxError &&
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    (err as { status?: unknown }).status === 400
  );
}

export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  const correlationId = req.correlationId;

  if (err instanceof AppError) {
    if (err instanceof TooManyRequestsError) {
      res.setHeader('Retry-After', String(err.retryAfter));
    }

    if (err.statusCode >= 500) {
      logger.error(
        {
          correlationId,
          code: err.code,
          statusCode: err.statusCode,
          method: req.method,
          path: req.originalUrl,
          err,
        },
        err.message,
      );
    } else {
      logger.warn(
        {
          correlationId,
          code: err.code,
          statusCode: err.statusCode,
          method: req.method,
          path: req.originalUrl,
        },
        err.message,
      );
    }

    const body: ErrorResponseBody = {
      success: false,
      error: err.code,
      message: err.message,
      correlationId,
    };

    if (err.details !== undefined) {
      body.details = err.details;
    }

    res.status(err.statusCode).json(body);
    return;
  }

  if (isJsonSyntaxError(err)) {
    const body: ErrorResponseBody = {
      success: false,
      error: ERROR_CODES.INVALID_JSON,
      message: 'Malformed JSON request body',
      correlationId,
    };
    res.status(400).json(body);
    return;
  }

  const errorObj = err instanceof Error ? err : new Error(String(err));

  if (isProduction()) {
    logger.error(
      {
        correlationId,
        method: req.method,
        path: req.originalUrl,
        errorName: errorObj.name,
        message: errorObj.message,
      },
      'unhandled error',
    );
  } else {
    logger.error(
      {
        correlationId,
        method: req.method,
        path: req.originalUrl,
        query: sanitizeForLog(req.query),
        body: sanitizeForLog(req.body),
        err: errorObj,
      },
      'unhandled error',
    );
  }

  const body: ErrorResponseBody = {
    success: false,
    error: ERROR_CODES.SERVER_ERROR,
    message: 'Internal Server Error',
    correlationId,
  };

  res.status(500).json(body);
};
