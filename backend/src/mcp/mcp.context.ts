import type { AuthInfo } from '@modelcontextprotocol/server';
import type { AuthType, AuthUserRole } from '../types/express.js';
import { ERROR_CODES, UnauthorizedError } from '../shared/errors.js';

export interface McpUserContext {
  userId: string;
  role: AuthUserRole;
  email: string;
  authType: AuthType;
}

export function extractMcpUser(authInfo: AuthInfo | undefined): McpUserContext {
  const extra = authInfo?.extra;
  if (
    !extra ||
    typeof extra['userId'] !== 'string' ||
    (extra['role'] !== 'USER' && extra['role'] !== 'ADMIN') ||
    typeof extra['email'] !== 'string'
  ) {
    throw new UnauthorizedError('Verified MCP authentication context missing', ERROR_CODES.MCP_UNAUTHORIZED);
  }

  return {
    userId: extra['userId'],
    role: extra['role'],
    email: extra['email'],
    authType: extra['authType'] === 'mcp_pat' ? 'mcp_pat' : 'jwt',
  };
}

export function buildWebBookingUrl(frontendUrl: string, bookingId: string): string {
  return `${frontendUrl.replace(/\/$/, '')}/bookings/${encodeURIComponent(bookingId)}`;
}
