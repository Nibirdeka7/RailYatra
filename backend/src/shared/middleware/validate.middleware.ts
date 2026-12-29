import type { Request, RequestHandler } from 'express';
import { z } from 'zod/v4';
import { ValidationError } from '../errors.js';

export interface RequestValidationSchemas {
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
}

/**
 * Validates request `body`, `query`, and `params` with Zod v4.
 * Parsed results are stored on `req.validated` (avoiding mutation of Express 5's
 * read-only `req.query` getter); `req.body` is also updated with the parsed value.
 */
export function validate(schemas: RequestValidationSchemas): RequestHandler {
  return (req, _res, next) => {
    const validated: NonNullable<Request['validated']> = {};

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) {
        next(new ValidationError('Invalid route parameters', z.flattenError(result.error)));
        return;
      }
      validated.params = result.data;
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) {
        next(new ValidationError('Invalid query parameters', z.flattenError(result.error)));
        return;
      }
      validated.query = result.data;
    }

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (!result.success) {
        next(new ValidationError('Invalid request body', z.flattenError(result.error)));
        return;
      }
      validated.body = result.data;
      req.body = result.data;
    }

    req.validated = validated;
    next();
  };
}

export function getValidatedBody<T>(req: Request): T {
  return (req.validated?.body ?? req.body) as T;
}

export function getValidatedQuery<T>(req: Request): T {
  return (req.validated?.query ?? req.query) as T;
}

export function getValidatedParams<T>(req: Request): T {
  return (req.validated?.params ?? req.params) as T;
}
