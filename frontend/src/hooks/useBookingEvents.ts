import { useEffect, useState } from 'react';
import { streamSse } from '../api/sseClient';

export interface LiveBookingUpdate {
  bookingId: string;
  pnr?: string;
  status: string;
  lockExpiresInSeconds?: number | null;
  reason?: string | null;
  timestamp?: string;
}

/**
 * Live `fetch()` ReadableStream SSE subscription to `GET /api/bookings/:bookingId/events`.
 * Replaces legacy polling with real-time server push + AbortController cleanup.
 */
export function useBookingEvents(bookingId: string | undefined, enabled = true) {
  const [latestEvent, setLatestEvent] = useState<LiveBookingUpdate | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!bookingId || !enabled) {
      return;
    }

    const controller = new AbortController();

    void (async () => {
      try {
        setConnected(true);
        await streamSse({
          path: `/bookings/${bookingId}/events`,
          method: 'GET',
          signal: controller.signal,
          onEvent: (evt) => {
            if (evt.event === 'booking_updated' && typeof evt.data === 'object' && evt.data !== null) {
              setLatestEvent(evt.data as LiveBookingUpdate);
            }
          },
        });
      } catch {
        // Ignore abort errors on unmount / reconnect
      } finally {
        if (!controller.signal.aborted) {
          setConnected(false);
        }
      }
    })();

    return () => {
      controller.abort();
      setConnected(false);
    };
  }, [bookingId, enabled]);

  return { latestEvent, connected };
}
