import { z } from 'zod/v4';
import type { AgentSseEventType } from './streaming/sse.js';

export const chatRequestSchema = z.object({
  message: z.string().trim().min(1, { error: 'Message is required' }).max(2000),
  conversationId: z.uuid({ error: 'Invalid conversationId' }).optional(),
});

export const conversationIdParamsSchema = z.object({
  conversationId: z.uuid({ error: 'Invalid conversationId' }),
});

export const bookingEventsParamsSchema = z.object({
  bookingId: z.uuid({ error: 'Invalid bookingId' }),
});

export type ChatRequestInput = z.infer<typeof chatRequestSchema>;
export type ConversationIdParams = z.infer<typeof conversationIdParamsSchema>;
export type BookingEventsParams = z.infer<typeof bookingEventsParamsSchema>;

export interface AgentSseEnvelope<T = unknown> {
  event: AgentSseEventType;
  data: T;
}
