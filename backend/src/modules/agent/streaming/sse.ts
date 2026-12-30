import type { Response } from 'express';

export type AgentSseEventType =
  | 'session'
  | 'token'
  | 'tool_start'
  | 'tool_end'
  | 'preview_ready'
  | 'payment_ready'
  | 'booking_updated'
  | 'usage'
  | 'done'
  | 'error';

export interface AgentSseEvent {
  event: AgentSseEventType;
  data: unknown;
}

/**
 * Formats a typed Server-Sent Event frame according to the WHATWG EventSource wire format.
 */
export function formatSseEvent(event: AgentSseEventType, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

/**
 * Configures an Express response for unbuffered SSE streaming.
 */
export function initSseResponse(res: Response): void {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
}

export function writeSseEvent(
  res: Response,
  event: AgentSseEventType,
  data: unknown,
): void {
  if (res.writableEnded || res.destroyed) {
    return;
  }
  res.write(formatSseEvent(event, data));
}

export function writeSseKeepAlive(res: Response): void {
  if (res.writableEnded || res.destroyed) {
    return;
  }
  res.write(': keep-alive\n\n');
}

/**
 * Starts a periodic keep-alive heartbeat and returns a cleanup callback.
 */
export function startSseKeepAlive(res: Response, intervalMs = 15_000): () => void {
  const timer = setInterval(() => {
    writeSseKeepAlive(res);
  }, intervalMs);

  return () => {
    clearInterval(timer);
  };
}
