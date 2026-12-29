import { API_BASE, getAccessToken } from '../api/client';

export interface ParsedSseEvent {
  event: string;
  data: unknown;
}

/**
 * Streams Server-Sent Events over `fetch()` ReadableStream so authenticated
 * `Authorization: Bearer` headers, POST bodies, and `AbortController` work cleanly
 * (browser `EventSource` cannot send custom auth headers or POST payloads).
 */
export async function streamSse(params: {
  path: string;
  method?: 'GET' | 'POST';
  body?: unknown;
  signal: AbortSignal;
  onEvent: (evt: ParsedSseEvent) => void;
}): Promise<void> {
  const headers: Record<string, string> = {
    Accept: 'text/event-stream',
  };

  const token = getAccessToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (params.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${API_BASE}${params.path}`, {
    method: params.method ?? 'GET',
    headers,
    credentials: 'include',
    ...(params.body !== undefined ? { body: JSON.stringify(params.body) } : {}),
    signal: params.signal,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(errText || `SSE request failed with status ${response.status}`);
  }

  if (!response.body) {
    throw new Error('SSE response stream is empty');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        if (frame.trim().length === 0 || frame.startsWith(':')) {
          continue;
        }

        let eventName = 'message';
        const dataLines: string[] = [];

        for (const line of frame.split('\n')) {
          if (line.startsWith('event:')) {
            eventName = line.slice('event:'.length).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice('data:'.length).trim());
          }
        }

        if (dataLines.length === 0) {
          continue;
        }

        const rawData = dataLines.join('\n');
        try {
          params.onEvent({ event: eventName, data: JSON.parse(rawData) });
        } catch {
          params.onEvent({ event: eventName, data: rawData });
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}
