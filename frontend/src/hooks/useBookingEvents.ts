import { useEffect, useState } from 'react';
import { streamSse } from '../api/sse';
import type { LiveBookingUpdateEvent } from '../types/api';

export function useBookingEvents(bookingId: string | undefined, enabled = true) {
  const [latestEvent, setLatestEvent] = useState<LiveBookingUpdateEvent | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!bookingId || !enabled) {
      return;
    }

    let cancelled = false;
    let activeController: AbortController | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const connect = async () => {
      if (cancelled) return;
      activeController = new AbortController();

      try {
        setConnected(true);
        await streamSse({
          path: `/bookings/${bookingId}/events`,
          method: 'GET',
          signal: activeController.signal,
          onEvent: (evt) => {
            attempt = 0;
            if (
              evt.event === 'booking_updated' &&
              typeof evt.data === 'object' &&
              evt.data !== null
            ) {
              setLatestEvent(evt.data as LiveBookingUpdateEvent);
            }
          },
        });
      } catch {
        // retry silently on transient network blip unless aborted
      } finally {
        if (!cancelled) {
          setConnected(false);
          attempt += 1;
          if (attempt <= 5) {
            const delay = Math.min(1000 * 2 ** (attempt - 1), 15_000);
            retryTimer = setTimeout(() => {
              void connect();
            }, delay);
          }
        }
      }
    };

    void connect();

    return () => {
      cancelled = true;
      if (retryTimer) {
        clearTimeout(retryTimer);
      }
      activeController?.abort();
      setConnected(false);
    };
  }, [bookingId, enabled]);

  return { latestEvent, connected };
}
