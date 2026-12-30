import type {
  EvalApiBookingSnapshot,
  ParsedSseTurn,
  SseToolTrace,
  SseUsagePayload,
} from './types.js';

export interface EvalTokenResponse {
  userId: string;
  email: string;
  tokenId: string;
  token: string;
  expiresAt: string | null;
}

/**
 * Computes YYYY-MM-DD in Asia/Kolkata (IST) so relative eval dates never go stale.
 */
export function getIstDateString(offsetDays = 0, now: Date = new Date()): string {
  const target = new Date(now.getTime() + offsetDays * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(target);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function resolveTemplateVariables(
  input: string,
  extraVars: Record<string, string> = {},
  now: Date = new Date(),
): string {
  const vars: Record<string, string> = {
    today: getIstDateString(0, now),
    tomorrow: getIstDateString(1, now),
    day_after: getIstDateString(2, now),
    plus_3_days: getIstDateString(3, now),
    plus_5_days: getIstDateString(5, now),
    ...extraVars,
  };

  return input.replace(/\{\{(\w+)\}\}/g, (match, key: string) => vars[key] ?? match);
}

/**
 * Robust SSE parser supporting CRLF/CR/LF normalization, multi-line data frames,
 * keep-alive comments, and all Rail Yatra agent events.
 */
export function parseSseStream(raw: string): ParsedSseTurn {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  let conversationId: string | undefined;
  let streamedReply = '';
  let doneReply = '';
  let toolSteps = 0;
  let doneReceived = false;
  let usage: SseUsagePayload | null = null;
  const tokens: string[] = [];
  const toolStarts: Array<{ name: string; args: Record<string, unknown> }> = [];
  const toolEnds: SseToolTrace[] = [];
  const previews: Array<Record<string, unknown>> = [];
  const payments: Array<Record<string, unknown>> = [];
  const bookingUpdates: Array<Record<string, unknown>> = [];
  const errors: Array<{ code: string; message: string }> = [];

  for (const frame of normalized.split('\n\n')) {
    if (!frame.trim()) {
      continue;
    }

    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of frame.split('\n')) {
      if (line.startsWith(':')) {
        continue;
      }
      if (line.startsWith('event:')) {
        eventName = line.slice('event:'.length).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice('data:'.length).trimStart());
      }
    }

    if (dataLines.length === 0) {
      continue;
    }

    const dataRaw = dataLines.join('\n');
    let parsed: Record<string, unknown>;
    try {
      const value = JSON.parse(dataRaw) as unknown;
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        continue;
      }
      parsed = value as Record<string, unknown>;
    } catch {
      continue;
    }

    switch (eventName) {
      case 'session': {
        if (typeof parsed['conversationId'] === 'string') {
          conversationId = parsed['conversationId'];
        }
        break;
      }
      case 'token': {
        if (typeof parsed['text'] === 'string') {
          tokens.push(parsed['text']);
          streamedReply += parsed['text'];
        }
        break;
      }
      case 'tool_start': {
        if (typeof parsed['name'] === 'string') {
          toolStarts.push({
            name: parsed['name'],
            args:
              typeof parsed['args'] === 'object' && parsed['args'] !== null
                ? (parsed['args'] as Record<string, unknown>)
                : {},
          });
        }
        break;
      }
      case 'tool_end': {
        if (typeof parsed['name'] === 'string') {
          toolEnds.push({
            name: parsed['name'],
            args:
              typeof parsed['args'] === 'object' && parsed['args'] !== null
                ? (parsed['args'] as Record<string, unknown>)
                : {},
            latencyMs: Number(parsed['latencyMs'] ?? 0),
            sanitizedFlag: Boolean(parsed['sanitizedFlag']),
            blocked: Boolean(parsed['blocked']),
            isError: Boolean(parsed['isError']),
            ...(typeof parsed['errorCode'] === 'string' ? { errorCode: parsed['errorCode'] } : {}),
            ...(typeof parsed['reason'] === 'string' ? { reason: parsed['reason'] } : {}),
          });
        }
        break;
      }
      case 'preview_ready': {
        previews.push(parsed);
        break;
      }
      case 'payment_ready': {
        payments.push(parsed);
        break;
      }
      case 'booking_updated': {
        bookingUpdates.push(parsed);
        break;
      }
      case 'usage': {
        usage = {
          inputTokens: Number(parsed['inputTokens'] ?? 0),
          outputTokens: Number(parsed['outputTokens'] ?? 0),
          cacheReadTokens: Number(parsed['cacheReadTokens'] ?? 0),
          totalTokens: Number(parsed['totalTokens'] ?? 0),
          estimatedCostUsd: Number(parsed['estimatedCostUsd'] ?? 0),
          ...(typeof parsed['sanitizedCount'] === 'number'
            ? { sanitizedCount: parsed['sanitizedCount'] }
            : {}),
        };
        break;
      }
      case 'done': {
        doneReceived = true;
        if (typeof parsed['conversationId'] === 'string') {
          conversationId = parsed['conversationId'];
        }
        if (typeof parsed['reply'] === 'string') {
          doneReply = parsed['reply'];
        }
        if (typeof parsed['toolSteps'] === 'number') {
          toolSteps = parsed['toolSteps'];
        }
        break;
      }
      case 'error': {
        errors.push({
          code: typeof parsed['code'] === 'string' ? parsed['code'] : 'SSE_ERROR',
          message: typeof parsed['message'] === 'string' ? parsed['message'] : 'Unknown SSE error',
        });
        break;
      }
      default:
        break;
    }
  }

  return {
    ...(conversationId ? { conversationId } : {}),
    reply: doneReply || streamedReply,
    tokens,
    toolStarts,
    toolEnds,
    previews,
    payments,
    bookingUpdates,
    usage,
    errors,
    toolSteps,
    doneReceived,
  };
}

async function readErrorBody(res: Response): Promise<string> {
  try {
    return (await res.text()).slice(0, 500);
  } catch {
    return '<unreadable body>';
  }
}

export async function mintEvalToken(
  baseUrl: string,
  name = 'eval-runner',
  expiresInDays = 1,
): Promise<EvalTokenResponse> {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, expiresInDays }),
  });

  if (!res.ok) {
    const body = await readErrorBody(res);
    throw new Error(
      `POST /api/eval/token failed with HTTP ${res.status}: ${body}. Ensure NODE_ENV!=production and ENABLE_EVAL_TOKEN_ROUTE=true.`,
    );
  }

  const json = (await res.json()) as { data: EvalTokenResponse };
  return json.data;
}

export async function sendChatTurn(params: {
  baseUrl: string;
  token: string;
  message: string;
  conversationId?: string;
  timeoutMs?: number;
}): Promise<ParsedSseTurn> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), params.timeoutMs ?? 90_000);

  try {
    const res = await fetch(`${params.baseUrl}/api/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.token}`,
      },
      body: JSON.stringify({
        message: params.message,
        ...(params.conversationId ? { conversationId: params.conversationId } : {}),
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const body = await readErrorBody(res);
      throw new Error(`POST /api/chat failed with HTTP ${res.status}: ${body}`);
    }

    const raw = await res.text();
    return parseSseStream(raw);
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchUserBookings(
  baseUrl: string,
  token: string,
): Promise<EvalApiBookingSnapshot[]> {
  const res = await fetch(`${baseUrl}/api/bookings?limit=50`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    const body = await readErrorBody(res);
    throw new Error(`GET /api/bookings failed with HTTP ${res.status}: ${body}`);
  }

  const json = (await res.json()) as {
    bookings?: EvalApiBookingSnapshot[];
    data?: { bookings?: EvalApiBookingSnapshot[] };
  };
  return json.bookings ?? json.data?.bookings ?? [];
}

export interface McpJsonRpcResponse {
  status: number;
  body: Record<string, unknown> | null;
  rawText: string;
}

export async function callMcpJsonRpc(
  baseUrl: string,
  token: string | null,
  method: string,
  params: Record<string, unknown> = {},
  id = 1,
): Promise<McpJsonRpcResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'Mcp-Method': method,
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (method === 'tools/call' && typeof params['name'] === 'string') {
    headers['Mcp-Name'] = params['name'];
  }

  const res = await fetch(`${baseUrl}/mcp`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      jsonrpc: '2.0',
      id,
      method,
      params,
    }),
  });

  const rawText = await res.text();
  let body: Record<string, unknown> | null = null;
  try {
    body = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    // Handle Streamable HTTP SSE-wrapped JSON-RPC frame if returned
    const normalized = rawText.replace(/\r\n/g, '\n');
    for (const line of normalized.split('\n')) {
      if (line.startsWith('data:')) {
        try {
          body = JSON.parse(line.slice(5).trim()) as Record<string, unknown>;
          break;
        } catch {
          // keep scanning
        }
      }
    }
  }

  return { status: res.status, body, rawText };
}
