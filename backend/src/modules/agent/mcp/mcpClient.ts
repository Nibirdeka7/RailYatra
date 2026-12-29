import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { AuthInfo } from '@modelcontextprotocol/server';
import { mcpHandler } from '../../../mcp/mcp.routes.js';
import type { AuthType, AuthUserRole } from '../../../types/express.js';
import type { NormalizedMcpToolResult } from '../state/agent.state.js';
import { normalizeMcpToolResult } from './toolAdapter.js';

export interface AgentMcpToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface AgentMcpSession {
  listTools(): Promise<AgentMcpToolDef[]>;
  callTool(name: string, args: Record<string, unknown>): Promise<NormalizedMcpToolResult>;
  close(): Promise<void>;
}

export interface CreateAgentMcpSessionParams {
  userId: string;
  role: AuthUserRole;
  email: string;
  authType: AuthType;
  bearerToken: string;
  correlationId?: string;
}

/**
 * Dogfoods our own stateless `/mcp` server in-process via `@modelcontextprotocol/client`,
 * guaranteeing identical Zod schemas, authInfo scoping, and guardrails as external MCP clients.
 */
export async function createAgentMcpSession(
  params: CreateAgentMcpSessionParams,
): Promise<AgentMcpSession> {
  const authInfo: AuthInfo = {
    token: params.bearerToken,
    clientId: 'rail-genie-agent',
    scopes: [],
    extra: {
      userId: params.userId,
      role: params.role,
      email: params.email,
      authType: params.authType,
    },
  };

  const inProcessFetch = async (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const request = input instanceof Request ? input : new Request(input, init);
    const headers = new Headers(request.headers);
    headers.set('Authorization', `Bearer ${params.bearerToken}`);
    if (params.correlationId) {
      headers.set('x-correlation-id', params.correlationId);
    }

    const clonedBody =
      request.method === 'POST' ? await request.clone().text().catch(() => '') : '';

    if (clonedBody) {
      try {
        const parsed = JSON.parse(clonedBody) as { method?: unknown; params?: { name?: unknown } };
        if (typeof parsed.method === 'string') {
          headers.set('Mcp-Method', parsed.method);
        }
        if (parsed.method === 'tools/call' && typeof parsed.params?.name === 'string') {
          headers.set('Mcp-Name', parsed.params.name);
        }
      } catch {
        // leave header unset on non-JSON body
      }
    }

    const enrichedRequest = new Request(request.url, {
      method: request.method,
      headers,
      ...(request.method !== 'GET' && request.method !== 'HEAD' ? { body: clonedBody } : {}),
    });

    return mcpHandler.fetch(enrichedRequest, { authInfo });
  };

  const transport = new StreamableHTTPClientTransport(new URL('http://in-process.local/mcp'), {
    fetch: inProcessFetch,
  });

  const client = new Client({
    name: 'rail-genie-agent',
    version: '1.0.0',
  });

  await client.connect(transport);

  return {
    async listTools() {
      const result = await client.listTools();
      return result.tools.map((tool) => ({
        name: tool.name,
        description: tool.description ?? '',
        inputSchema: tool.inputSchema,
      }));
    },

    async callTool(name: string, args: Record<string, unknown>) {
      const result = await client.callTool({
        name,
        arguments: args,
      });

      return normalizeMcpToolResult(result);
    },

    async close() {
      await transport.close();
    },
  };
}
