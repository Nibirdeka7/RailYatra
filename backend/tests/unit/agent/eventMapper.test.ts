import { describe, expect, it } from 'vitest';
import {
  mapBlockedToolEndEvent,
  mapDoneEvent,
  mapErrorEvent,
  mapExecutedToolEndEvent,
  mapPaymentReadyEvent,
  mapTokenEvent,
  mapToolStartEvent,
  mapUsageEvent,
} from '../../../src/modules/agent/streaming/eventMapper.js';
import { formatSseEvent } from '../../../src/modules/agent/streaming/sse.js';

describe('SSE formatting and eventMapper', () => {
  it('formats typed events according to the EventSource wire format', () => {
    const tokenFrame = formatSseEvent('token', { text: 'Hello ' });
    expect(tokenFrame).toBe('event: token\ndata: {"text":"Hello "}\n\n');

    const paymentFrame = formatSseEvent('payment_ready', {
      bookingId: 'b-1',
      pnr: 'RG12345678',
      amount: '2000.00',
      sandboxMode: true,
    });
    expect(paymentFrame).toBe(
      'event: payment_ready\ndata: {"bookingId":"b-1","pnr":"RG12345678","amount":"2000.00","sandboxMode":true}\n\n',
    );
  });

  it('maps agent lifecycle artifacts into typed SSE events', () => {
    expect(mapTokenEvent('hi')).toEqual({ event: 'token', data: { text: 'hi' } });
    expect(mapToolStartEvent({ name: 'search_trains', args: { from: 'NDLS' } })).toEqual({
      event: 'tool_start',
      data: { name: 'search_trains', args: { from: 'NDLS' } },
    });

    const blocked = mapBlockedToolEndEvent({
      call: { name: 'create_booking', args: {} },
      code: 'CONFIRMATION_INVALID',
      reason: 'not confirmed',
      recovery: 'call preview_booking',
    });
    expect(blocked.event).toBe('tool_end');
    expect((blocked.data as { blocked: boolean; errorCode: string }).blocked).toBe(true);
    expect((blocked.data as { errorCode: string }).errorCode).toBe('CONFIRMATION_INVALID');

    const executed = mapExecutedToolEndEvent({
      call: { name: 'search_trains', args: {} },
      result: { isError: false, text: 'ok' },
      latencyMs: 12.5,
      sanitizedFlag: true,
      blocked: false,
    });
    expect((executed.data as { sanitizedFlag: boolean; latencyMs: number }).sanitizedFlag).toBe(
      true,
    );

    expect(
      mapPaymentReadyEvent({
        bookingId: 'b-1',
        pnr: 'RG12345678',
        amount: '2000.00',
        currency: 'INR',
        lockExpiresAt: '2026-12-29T16:00:00.000Z',
        razorpayOrderId: null,
        paymentLinkUrl: null,
        webUrl: 'http://localhost:5173/bookings/b-1',
        sandboxMode: true,
      }).event,
    ).toBe('payment_ready');

    expect(
      mapUsageEvent({ inputTokens: 100, outputTokens: 20, totalTokens: 120, estimatedCostUsd: 0.001 })
        .event,
    ).toBe('usage');
    expect(mapDoneEvent({ conversationId: 'c-1', reply: 'ok', toolSteps: 1 }).event).toBe('done');
    expect(mapErrorEvent('AGENT_ERROR', 'boom').event).toBe('error');
  });
});
