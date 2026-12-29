import { EventEmitter } from 'node:events';
import { logger } from '../../config/logger.js';
import { ensureRedisConnected, getRedisClient } from '../../config/redis.js';

export interface BookingEventPayload {
  bookingId: string;
  userId: string;
  status: string;
  pnr?: string;
  reason?: string | null;
  timestamp: string;
}

const CHANNEL = 'rail-genie:booking-events';

class BookingEventsHub {
  private readonly emitter = new EventEmitter();
  private subscribed = false;

  constructor() {
    this.emitter.setMaxListeners(200);
  }

  private async ensureRedisSubscription(): Promise<void> {
    if (this.subscribed) {
      return;
    }

    const baseClient = getRedisClient();
    if (!baseClient) {
      return;
    }

    try {
      const subscriber = baseClient.duplicate();
      subscriber.on('error', (err) => {
        logger.warn({ err: err.message }, 'booking events redis subscriber error');
      });
      await subscriber.connect();
      await subscriber.subscribe(CHANNEL);
      subscriber.on('message', (_channel, rawMessage) => {
        try {
          const event = JSON.parse(rawMessage) as BookingEventPayload;
          this.emitLocal(event);
        } catch {
          // ignore malformed messages
        }
      });
      this.subscribed = true;
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err) },
        'booking events falling back to local EventEmitter',
      );
    }
  }

  private emitLocal(event: BookingEventPayload): void {
    this.emitter.emit(`booking:${event.bookingId}`, event);
    this.emitter.emit(`user:${event.userId}`, event);
  }

  async publish(event: BookingEventPayload): Promise<void> {
    this.emitLocal(event);

    const redis = await ensureRedisConnected();
    if (redis) {
      try {
        await redis.publish(CHANNEL, JSON.stringify(event));
      } catch (err) {
        logger.warn(
          { err: err instanceof Error ? err.message : String(err) },
          'failed to publish booking event to Redis',
        );
      }
    }
  }

  subscribeBooking(bookingId: string, listener: (event: BookingEventPayload) => void): () => void {
    void this.ensureRedisSubscription();
    const key = `booking:${bookingId}`;
    this.emitter.on(key, listener);
    return () => {
      this.emitter.off(key, listener);
    };
  }

  subscribeUser(userId: string, listener: (event: BookingEventPayload) => void): () => void {
    void this.ensureRedisSubscription();
    const key = `user:${userId}`;
    this.emitter.on(key, listener);
    return () => {
      this.emitter.off(key, listener);
    };
  }
}

export const bookingEvents = new BookingEventsHub();
