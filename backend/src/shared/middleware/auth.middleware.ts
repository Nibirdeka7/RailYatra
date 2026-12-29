import { createHash } from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../db/prisma.js';
import type { AuthUserRole } from '../../types/express.js';
import { ERROR_CODES, ForbiddenError, UnauthorizedError } from '../errors.js';

export const MCP_PAT_PREFIX = 'rg_pat_';

export function hashMcpToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

function extractBearerOrCookieToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token.length > 0) {
      return token;
    }
  }

  const cookies = req.cookies as Record<string, unknown> | undefined;
  const cookieToken = cookies?.['accessToken'];
  if (typeof cookieToken === 'string' && cookieToken.trim().length > 0) {
    return cookieToken.trim();
  }

  return null;
}

interface JwtAccessPayload extends jwt.JwtPayload {
  id?: unknown;
  role?: unknown;
}

function isValidRole(value: unknown): value is AuthUserRole {
  return value === 'USER' || value === 'ADMIN';
}

async function authenticateMcpToken(rawToken: string, req: Request): Promise<void> {
  const tokenHash = hashMcpToken(rawToken);
  const record = await prisma.mcpToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: { id: true, role: true },
      },
    },
  });

  if (!record || record.revokedAt !== null) {
    throw new UnauthorizedError('Invalid or revoked MCP token', ERROR_CODES.MCP_UNAUTHORIZED);
  }

  if (record.expiresAt && record.expiresAt.getTime() <= Date.now()) {
    throw new UnauthorizedError('MCP token expired', ERROR_CODES.TOKEN_EXPIRED);
  }

  // Update lastUsedAt asynchronously without blocking the request
  prisma.mcpToken
    .update({
      where: { id: record.id },
      data: { lastUsedAt: new Date() },
    })
    .catch((err: unknown) => {
      (req.log ?? logger).warn(
        { tokenId: record.id, err: err instanceof Error ? err.message : String(err) },
        'failed to update mcp token lastUsedAt',
      );
    });

  req.user = {
    id: record.user.id,
    role: record.user.role,
    authType: 'mcp_pat',
  };
}

function authenticateJwt(rawToken: string, req: Request): void {
  try {
    const decoded = jwt.verify(rawToken, env.JWT_ACCESS_SECRET) as JwtAccessPayload;
    if (typeof decoded.id !== 'string' || decoded.id.length === 0) {
      throw new UnauthorizedError('Invalid token payload', ERROR_CODES.TOKEN_INVALID);
    }

    const role: AuthUserRole = isValidRole(decoded.role) ? decoded.role : 'USER';
    req.user = {
      id: decoded.id,
      role,
      authType: 'jwt',
    };
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      throw err;
    }
    if (err instanceof Error && err.name === 'TokenExpiredError') {
      throw new UnauthorizedError('Access token expired', ERROR_CODES.TOKEN_EXPIRED);
    }
    if (err instanceof Error && err.name === 'JsonWebTokenError') {
      throw new UnauthorizedError('Invalid access token', ERROR_CODES.TOKEN_INVALID);
    }
    throw err;
  }
}

/**
 * Authenticates requests via either:
 * 1) JWT Access Token (`Authorization: Bearer` or httpOnly `accessToken` cookie)
 * 2) Long-lived MCP Personal Access Token (`rg_pat_...`, SHA-256 hashed in `mcp_tokens`)
 */
export const requireAuth: RequestHandler = (req, _res, next) => {
  void (async () => {
    const token = extractBearerOrCookieToken(req);
    if (!token) {
      throw new UnauthorizedError('Authorization token missing', ERROR_CODES.UNAUTHORIZED);
    }

    if (token.startsWith(MCP_PAT_PREFIX)) {
      await authenticateMcpToken(token, req);
    } else {
      authenticateJwt(token, req);
    }

    next();
  })().catch(next);
};

export function requireRole(...allowedRoles: AuthUserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      next(new UnauthorizedError('Authentication required', ERROR_CODES.UNAUTHORIZED));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(new ForbiddenError('Insufficient permissions', ERROR_CODES.FORBIDDEN));
      return;
    }

    next();
  };
}
