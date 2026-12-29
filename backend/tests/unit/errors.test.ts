import { describe, expect, it } from 'vitest';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ERROR_CODES,
  ForbiddenError,
  GatewayTimeoutError,
  InternalServerError,
  NotFoundError,
  ServiceUnavailableError,
  TooManyRequestsError,
  UnauthorizedError,
  ValidationError,
} from '../../src/shared/errors.js';

describe('error hierarchy', () => {
  it('exposes all required machine-readable error codes', () => {
    expect(ERROR_CODES.SEATS_UNAVAILABLE).toBe('SEATS_UNAVAILABLE');
    expect(ERROR_CODES.SEATS_LOCKED).toBe('SEATS_LOCKED');
    expect(ERROR_CODES.CONFIRMATION_INVALID).toBe('CONFIRMATION_INVALID');
    expect(ERROR_CODES.CONFIRMATION_EXPIRED).toBe('CONFIRMATION_EXPIRED');
    expect(ERROR_CODES.STALE_STATE).toBe('STALE_STATE');
    expect(ERROR_CODES.VALIDATION_ERROR).toBe('VALIDATION_ERROR');
    expect(ERROR_CODES.RATE_LIMITED).toBe('RATE_LIMITED');
    expect(ERROR_CODES.OTP_INVALID).toBe('OTP_INVALID');
    expect(ERROR_CODES.INVALID_CREDENTIALS).toBe('INVALID_CREDENTIALS');
    expect(ERROR_CODES.OAUTH_ONLY_ACCOUNT).toBe('OAUTH_ONLY_ACCOUNT');
  });

  it('constructs operational AppError subclasses with accurate status codes', () => {
    const badReq = new BadRequestError('bad', ERROR_CODES.OAUTH_ONLY_ACCOUNT);
    expect(badReq).toBeInstanceOf(AppError);
    expect(badReq.statusCode).toBe(400);
    expect(badReq.code).toBe('OAUTH_ONLY_ACCOUNT');
    expect(badReq.isOperational).toBe(true);

    const validation = new ValidationError('invalid', { field: ['required'] });
    expect(validation.statusCode).toBe(422);
    expect(validation.code).toBe('VALIDATION_ERROR');
    expect(validation.details).toEqual({ field: ['required'] });

    expect(new UnauthorizedError('no auth', ERROR_CODES.INVALID_CREDENTIALS).statusCode).toBe(401);
    expect(new ForbiddenError().statusCode).toBe(403);
    expect(new NotFoundError().statusCode).toBe(404);
    expect(new ConflictError('conflict', ERROR_CODES.SEATS_LOCKED).statusCode).toBe(409);

    const rateErr = new TooManyRequestsError('slow down', 120, ERROR_CODES.RATE_LIMITED);
    expect(rateErr.statusCode).toBe(429);
    expect(rateErr.retryAfter).toBe(120);
    expect(rateErr.code).toBe('RATE_LIMITED');

    const internal = new InternalServerError();
    expect(internal.statusCode).toBe(500);
    expect(internal.isOperational).toBe(false);

    expect(new ServiceUnavailableError().statusCode).toBe(503);
    expect(new GatewayTimeoutError().statusCode).toBe(504);
  });
});
