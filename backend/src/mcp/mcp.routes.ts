import { hostHeaderValidation, originValidation } from '@modelcontextprotocol/express';
import { toWebRequest } from '@modelcontextprotocol/node';
import { createMcpHandler, type AuthInfo } from '@modelcontextprotocol/server';
import { Router, type RequestHandler, type Response } from 'express';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { prisma } from '../db/prisma.js';
import {
  ERROR_CODES,
  parseCommaList,
  requireAuth,
  UnauthorizedError,
  userRouteRateLimit,
} from '../shared/index.js';
import { extractMcpUser } from './mcp.context.js';
import { createRailGenieMcpServer } from './mcp.server.js';

function normalizeHostname(entry: string): string {
  const trimmed = entry.trim();
  if (trimmed.length === 0) {
    return trimmed;
  }
  if (trimmed.startsWith('[')) {
    const endIdx = trimmed.indexOf(']');
    return endIdx > 0 ? trimmed.slice(0, endIdx + 1) : trimmed;
  }
  if (trimmed.includes('://')) {
    try {
      if (trimmed.endsWith('://*')) {
        return trimmed.toLowerCase();
      }
      return new URL(trimmed).hostname;
    } catch {
      return trimmed;
    }
  }
  const colonIdx = trimmed.indexOf(':');
  return colonIdx > 0 ? trimmed.slice(0, colonIdx) : trimmed;
}

const allowedHosts = (() => {
  const configured = parseCommaList(env.ALLOWED_HOSTS).map(normalizeHostname).filter(Boolean);
  return configured.length > 0 ? configured : ['localhost', '127.0.0.1', '[::1]'];
})();

const allowedOriginHostnames = (() => {
  const configured = parseCommaList(env.ALLOWED_ORIGINS).map(normalizeHostname).filter(Boolean);
  return configured.length > 0 ? configured : ['localhost', '127.0.0.1', '[::1]'];
})();

export const mcpHandler = createMcpHandler(
  (ctx) => createRailGenieMcpServer(extractMcpUser(ctx.authInfo)),
  {
    legacy: 'stateless',
    responseMode: 'auto',
    onerror: (err) => {
      logger.error({ err: err.message }, 'MCP handler error');
    },
    logger: {
      debug: (...args: unknown[]) => logger.debug({ args }, 'mcp sdk debug'),
      warn: (...args: unknown[]) => logger.warn({ args }, 'mcp sdk warn'),
    },
  },
);

export async function closeMcpHandler(): Promise<void> {
  await mcpHandler.close();
}

const attachMcpAuthInfo: RequestHandler = (req, _res, next) => {
  void (async () => {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required', ERROR_CODES.MCP_UNAUTHORIZED);
    }

    const userRecord = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { id: true, role: true, email: true },
    });

    if (!userRecord) {
      throw new UnauthorizedError('User account not found', ERROR_CODES.MCP_UNAUTHORIZED);
    }

    const rawAuth = req.headers.authorization;
    const token = rawAuth?.startsWith('Bearer ') ? rawAuth.slice('Bearer '.length).trim() : '';

    const authInfo: AuthInfo = {
      token,
      clientId: 'rail-genie-mcp',
      scopes: [],
      extra: {
        userId: userRecord.id,
        role: userRecord.role,
        email: userRecord.email,
        authType: req.user.authType,
      },
    };

    req.auth = authInfo;
    next();
  })().catch(next);
};

async function writeWebResponseToExpress(webResponse: globalThis.Response, res: Response): Promise<void> {
  res.status(webResponse.status);

  webResponse.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'transfer-encoding') {
      return;
    }
    res.setHeader(key, value);
  });

  if (!webResponse.body) {
    res.end();
    return;
  }

  const reader = (webResponse.body as ReadableStream<Uint8Array>).getReader();
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) {
        break;
      }
      if (!res.destroyed) {
        res.write(chunk.value);
      }
    }
  } finally {
    if (!res.destroyed) {
      res.end();
    }
  }
}

export const mcpRouter = Router();

// SDK v2 Host/Origin validation (replaces deprecated enableDnsRebindingProtection)
mcpRouter.use(hostHeaderValidation(allowedHosts));
mcpRouter.use(originValidation(allowedOriginHostnames));

// Strictly require verified Bearer auth (JWT or rg_pat_...) and (userId, Mcp-Name) rate limit
mcpRouter.use(requireAuth);
mcpRouter.use(userRouteRateLimit({ max: 120, windowMs: 60 * 1000, keyPrefix: 'mcp' }));
mcpRouter.use(attachMcpAuthInfo);

mcpRouter.all('/', (req, res, next) => {
  void (async () => {
    const hasParsedBody = req.method === 'POST' && req.body !== undefined;
    const webRequest = await toWebRequest(req, hasParsedBody ? req.body : undefined);
    const webResponse = await mcpHandler.fetch(webRequest, {
      authInfo: req.auth,
      ...(hasParsedBody ? { parsedBody: req.body } : {}),
    });
    await writeWebResponseToExpress(webResponse, res);
  })().catch(next);
});
