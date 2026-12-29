export const ERROR_CODES = {
  // Generic HTTP errors
  BAD_REQUEST: 'BAD_REQUEST',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_JSON: 'INVALID_JSON',
  UNAUTHORIZED: 'UNAUTHORIZED',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  TOKEN_INVALID: 'TOKEN_INVALID',
  FORBIDDEN: 'FORBIDDEN',
  CORS_FORBIDDEN: 'CORS_FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',
  RATE_LIMITED: 'RATE_LIMITED',
  SERVER_ERROR: 'SERVER_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  GATEWAY_TIMEOUT: 'GATEWAY_TIMEOUT',

  // Auth & OTP
  OTP_INVALID: 'OTP_INVALID',
  OTP_EXPIRED: 'OTP_EXPIRED',
  OTP_MAX_ATTEMPTS: 'OTP_MAX_ATTEMPTS',
  OTP_RATE_LIMITED: 'OTP_RATE_LIMITED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  OAUTH_ONLY_ACCOUNT: 'OAUTH_ONLY_ACCOUNT',
  ACCOUNT_ALREADY_EXISTS: 'ACCOUNT_ALREADY_EXISTS',

  // Domain: Catalog, Search, Inventory, Booking, Payment
  STATION_NOT_FOUND: 'STATION_NOT_FOUND',
  TRAIN_NOT_FOUND: 'TRAIN_NOT_FOUND',
  SEAT_UNAVAILABLE: 'SEAT_UNAVAILABLE',
  SEATS_UNAVAILABLE: 'SEATS_UNAVAILABLE',
  SEATS_LOCKED: 'SEATS_LOCKED',
  CONFIRMATION_INVALID: 'CONFIRMATION_INVALID',
  CONFIRMATION_EXPIRED: 'CONFIRMATION_EXPIRED',
  STALE_STATE: 'STALE_STATE',
  BOOKING_NOT_FOUND: 'BOOKING_NOT_FOUND',
  BOOKING_EXPIRED: 'BOOKING_EXPIRED',
  BOOKING_INVALID_STATE: 'BOOKING_INVALID_STATE',
  PAYMENT_FAILED: 'PAYMENT_FAILED',
  PAYMENT_SIGNATURE_INVALID: 'PAYMENT_SIGNATURE_INVALID',
  WEBHOOK_VERIFICATION_FAILED: 'WEBHOOK_VERIFICATION_FAILED',

  // MCP & Agent
  MCP_UNAUTHORIZED: 'MCP_UNAUTHORIZED',
  MCP_INVALID_PROTOCOL_VERSION: 'MCP_INVALID_PROTOCOL_VERSION',
  AGENT_ERROR: 'AGENT_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export interface AppErrorOptions {
  details?: unknown;
  isOperational?: boolean;
  cause?: unknown;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly details?: unknown;
  public readonly isOperational: boolean;

  constructor(
    message: string,
    statusCode: number,
    code: ErrorCode,
    options: AppErrorOptions = {},
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = options.details;
    this.isOperational = options.isOperational ?? true;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class BadRequestError extends AppError {
  constructor(
    message: string,
    code: ErrorCode = ERROR_CODES.BAD_REQUEST,
    options?: AppErrorOptions,
  ) {
    super(message, 400, code, options);
  }
}

export class ValidationError extends AppError {
  constructor(
    message = 'Validation failed',
    details?: unknown,
    code: ErrorCode = ERROR_CODES.VALIDATION_ERROR,
  ) {
    super(message, 422, code, { details });
  }
}

export class UnauthorizedError extends AppError {
  constructor(
    message = 'Authentication required',
    code: ErrorCode = ERROR_CODES.UNAUTHORIZED,
    options?: AppErrorOptions,
  ) {
    super(message, 401, code, options);
  }
}

export class ForbiddenError extends AppError {
  constructor(
    message = 'Access denied',
    code: ErrorCode = ERROR_CODES.FORBIDDEN,
    options?: AppErrorOptions,
  ) {
    super(message, 403, code, options);
  }
}

export class NotFoundError extends AppError {
  constructor(
    message = 'Resource not found',
    code: ErrorCode = ERROR_CODES.NOT_FOUND,
    options?: AppErrorOptions,
  ) {
    super(message, 404, code, options);
  }
}

export class ConflictError extends AppError {
  constructor(
    message: string,
    code: ErrorCode = ERROR_CODES.CONFLICT,
    options?: AppErrorOptions,
  ) {
    super(message, 409, code, options);
  }
}

export class TooManyRequestsError extends AppError {
  public readonly retryAfter: number;

  constructor(
    message = 'Too many requests',
    retryAfter = 60,
    code: ErrorCode = ERROR_CODES.RATE_LIMITED,
    options?: AppErrorOptions,
  ) {
    super(message, 429, code, options);
    this.retryAfter = retryAfter;
  }
}

export class InternalServerError extends AppError {
  constructor(
    message = 'Internal Server Error',
    code: ErrorCode = ERROR_CODES.SERVER_ERROR,
    options?: AppErrorOptions,
  ) {
    super(message, 500, code, { ...options, isOperational: options?.isOperational ?? false });
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(
    message = 'Service temporarily unavailable',
    code: ErrorCode = ERROR_CODES.SERVICE_UNAVAILABLE,
    options?: AppErrorOptions,
  ) {
    super(message, 503, code, options);
  }
}

export class GatewayTimeoutError extends AppError {
  constructor(
    message = 'Upstream gateway timed out',
    code: ErrorCode = ERROR_CODES.GATEWAY_TIMEOUT,
    options?: AppErrorOptions,
  ) {
    super(message, 504, code, options);
  }
}
