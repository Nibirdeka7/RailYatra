import type { Logger } from '../config/logger.js';

export type AuthUserRole = 'USER' | 'ADMIN';
export type AuthType = 'jwt' | 'mcp_pat';

export interface AuthenticatedUser {
  id: string;
  role: AuthUserRole;
  authType: AuthType;
}

declare global {
  namespace Express {
    interface Request {
      correlationId: string;
      log?: Logger;
      user?: AuthenticatedUser;
      validated?: {
        body?: unknown;
        query?: unknown;
        params?: unknown;
      };
    }
  }
}

export {};
