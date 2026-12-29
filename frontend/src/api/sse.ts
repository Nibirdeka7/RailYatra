import { API_BASE, getAccessToken, refreshAccessToken } from './client';

export interface ParsedSseEvent {
  event: string;
  data: unknown;
}

function parseSseErrorMessage(status: number, rawBody: string): string {
  const trimmed = rawBody.trim();
  if (trimmed.length > 0) {
    try {
      const parsed = JSON.parse(trimmed) as { message?: unknown; error?: unknown };
      if (typeof parsed.message === 'string' && parsed.message.trim().length > 0) {
        return parsed.message;
      }
      if (typeof parsed.error === 'string' && parsed.error.trim().length > 0) {
        return parsed.error;
      }
    } catch {
      return trimmed;
    }
  }
  return `Stream request failed (${status})`;
}

export async function streamSse(params: {
  path: string;
  method?: 'GET' | 'POST';
  body?: unknown;
  signal: AbortSignal;
  onEvent: (evt: ParsedSseEvent) => void;
}): Promise<void> {
  const runFetch = async (tokenOverride?: string | null): Promise<Response> => {
    const headers: Record<string, string> = {
      Accept: 'text/event-stream',
    };
    const token = tokenOverride !== undefined ? tokenOverride : getAccessToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (params.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    return fetch(`${API_BASE}${params.path}`, {
      method: params.method ?? 'GET',
      headers,
      credentials: 'include',
      ...(params.body !== undefined ? { body: JSON.stringify(params.body) } : {}),
      signal: params.signal,
    });
  };

  let response = await runFetch();

  if (response.status === 401 && !params.signal.aborted) {
    try {
      const refreshed = await refreshAccessToken();
      response = await runFetch(refreshed);
    } catch {
      throw new Error('Your session expired. Please sign in again.');
    }
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(parseSseErrorMessage(response.status, errText));
  }

  if (!response.body) {
    throw new Error('Stream response body is empty');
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
