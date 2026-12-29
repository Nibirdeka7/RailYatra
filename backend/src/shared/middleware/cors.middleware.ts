import cors from 'cors';
import type { RequestHandler } from 'express';
import { env } from '../../config/env.js';
import { ERROR_CODES, ForbiddenError } from '../errors.js';
import { parseCommaList } from '../utils.js';

const allowedOrigins = parseCommaList(env.ALLOWED_ORIGINS);

export const ALLOWED_CORS_HEADERS = [
  'Authorization',
  'Content-Type',
  'MCP-Protocol-Version',
  'Mcp-Method',
  'Mcp-Name',
  'x-correlation-id',
] as const;

export const ALLOWED_CORS_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const;

export const corsMiddleware: RequestHandler = cors({
  origin(origin, callback) {
    // Allow non-browser requests (curl, server-to-server, MCP clients, webhooks)
    if (!origin) {
      callback(null, true);
      return;
    }

    if (allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }

    callback(new ForbiddenError(`Origin "${origin}" is not allowed by CORS`, ERROR_CODES.CORS_FORBIDDEN));
  },
  credentials: true,
  methods: [...ALLOWED_CORS_METHODS],
  allowedHeaders: [...ALLOWED_CORS_HEADERS],
  exposedHeaders: ['x-correlation-id', 'Retry-After'],
});
