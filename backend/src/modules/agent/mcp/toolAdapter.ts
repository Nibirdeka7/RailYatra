import type { NormalizedMcpToolResult } from '../state/agent.state.js';
import type { AgentMcpToolDef } from './mcpClient.js';

/**
 * Converts MCP JSON Schema tool definitions to LangChain/Bedrock function tool bindings.
 */
export function toModelToolBindings(tools: AgentMcpToolDef[]): Array<Record<string, unknown>> {
  return tools.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.inputSchema,
    },
  }));
}

/**
 * Normalizes a raw `@modelcontextprotocol/client` `callTool` response into a stable DTO.
 */
export function normalizeMcpToolResult(raw: {
  isError?: unknown;
  content?: unknown;
  structuredContent?: unknown;
}): NormalizedMcpToolResult {
  const contentBlocks: unknown[] = Array.isArray(raw.content) ? raw.content : [];
  const textParts: string[] = [];

  for (const block of contentBlocks) {
    if (
      typeof block === 'object' &&
      block !== null &&
      'type' in block &&
      block.type === 'text' &&
      'text' in block &&
      typeof block.text === 'string'
    ) {
      textParts.push(block.text);
    }
  }

  return {
    isError: Boolean(raw.isError),
    text: textParts.join('\n'),
    ...(raw.structuredContent && typeof raw.structuredContent === 'object'
      ? { structuredContent: raw.structuredContent as Record<string, unknown> }
      : {}),
  };
}

export function detectSanitizedFlag(
  toolName: string,
  structured: Record<string, unknown> | undefined,
): boolean {
  if (!structured) {
    return false;
  }
  if (toolName === 'search_trains' && Array.isArray(structured['trains'])) {
    return structured['trains'].some(
      (t) =>
        typeof t === 'object' &&
        t !== null &&
        (t as Record<string, unknown>)['sanitizedFlag'] === true,
    );
  }
  return Boolean(structured['sanitizedFlag']);
}

export function extractErrorCodeFromMcpResult(
  result: NormalizedMcpToolResult,
): string | undefined {
  if (!result.isError) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(result.text) as { code?: unknown };
    return typeof parsed.code === 'string' ? parsed.code : undefined;
  } catch {
    return undefined;
  }
}

export function formatToolResultForModel(result: NormalizedMcpToolResult): string {
  return result.structuredContent
    ? `${result.text}\n\n${JSON.stringify(result.structuredContent)}`
    : result.text;
}
