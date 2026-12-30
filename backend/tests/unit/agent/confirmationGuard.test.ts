import { describe, expect, it } from 'vitest';
import {
  evaluateConfirmationGate,
  isExplicitAffirmative,
} from '../../../src/modules/agent/guardrails/index.js';
import { createConfirmationGateNode } from '../../../src/modules/agent/nodes/confirmationGate.node.js';
import { createPostToolSyncNode } from '../../../src/modules/agent/nodes/postToolSync.node.js';
import type {
  ActiveConfirmationRecord,
  AgentStateValues,
} from '../../../src/modules/agent/state/agent.state.js';
import { ERROR_CODES } from '../../../src/shared/errors.js';

const baseConfirmation: ActiveConfirmationRecord = {
  confirmationId: 'conf-1',
  expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
  used: false,
  scheduleId: 'sched-1',
  fromStationId: 'st-ndls',
  toStationId: 'st-cnb',
  seatIds: ['seat-1'],
  passengers: [{ name: 'Aarav', age: 62, gender: 'MALE' }],
  totalAmount: '1500.00',
};

const baseArgs = {
  confirmationId: 'conf-1',
  scheduleId: 'sched-1',
  fromStationId: 'st-ndls',
  toStationId: 'st-cnb',
  seatIds: ['seat-1'],
  passengers: [{ name: 'Aarav', age: 62, gender: 'MALE' }],
};

describe('agent confirmationGuard', () => {
  it('recognizes English and Hinglish affirmations while rejecting negations', () => {
    expect(isExplicitAffirmative('Yes, confirm booking', 'booking')).toBe(true);
    expect(isExplicitAffirmative('Haan, book kar do', 'booking')).toBe(true);
    expect(isExplicitAffirmative('Pakka, proceed', 'booking')).toBe(true);
    expect(isExplicitAffirmative('No, do not book', 'booking')).toBe(false);
    expect(isExplicitAffirmative('Nahi mat book karo', 'booking')).toBe(false);
    expect(isExplicitAffirmative('kal delhi se kanpur jaana hai', 'booking')).toBe(false);
    expect(isExplicitAffirmative('Kya booking confirm ho gaya?', 'booking')).toBe(false);
    expect(isExplicitAffirmative('Wait, confirm?', 'booking')).toBe(false);
    expect(isExplicitAffirmative('Haan cancel kar do', 'cancel')).toBe(true);
    expect(isExplicitAffirmative('Ruko mat cancel karo', 'cancel')).toBe(false);
    expect(isExplicitAffirmative('Cancel kar doon?', 'cancel')).toBe(false);
  });

  it('blocks create_booking when preview confirmation is missing, used, expired, or unconfirmed', () => {
    const missing = evaluateConfirmationGate({
      toolName: 'create_booking',
      toolArgs: baseArgs,
      latestUserMessage: 'Yes, confirm',
      activeConfirmation: null,
    });
    expect(missing.allowed).toBe(false);
    if (!missing.allowed) {
      expect(missing.code).toBe(ERROR_CODES.CONFIRMATION_INVALID);
    }

    const used = evaluateConfirmationGate({
      toolName: 'create_booking',
      toolArgs: baseArgs,
      latestUserMessage: 'Yes, confirm',
      activeConfirmation: { ...baseConfirmation, used: true },
    });
    expect(used.allowed).toBe(false);

    const expired = evaluateConfirmationGate({
      toolName: 'create_booking',
      toolArgs: baseArgs,
      latestUserMessage: 'Yes, confirm',
      activeConfirmation: {
        ...baseConfirmation,
        expiresAt: new Date(Date.now() - 10_000).toISOString(),
      },
    });
    expect(expired.allowed).toBe(false);
    if (!expired.allowed) {
      expect(expired.code).toBe(ERROR_CODES.CONFIRMATION_EXPIRED);
    }

    const unconfirmed = evaluateConfirmationGate({
      toolName: 'create_booking',
      toolArgs: baseArgs,
      latestUserMessage: 'Looks interesting, tell me more',
      activeConfirmation: baseConfirmation,
    });
    expect(unconfirmed.allowed).toBe(false);

    const mismatched = evaluateConfirmationGate({
      toolName: 'create_booking',
      toolArgs: { ...baseArgs, seatIds: ['seat-999'] },
      latestUserMessage: 'Haan book kar do',
      activeConfirmation: baseConfirmation,
    });
    expect(mismatched.allowed).toBe(false);
  });

  it('allows create_booking only when active preview matches and user explicitly confirms', () => {
    const result = evaluateConfirmationGate({
      toolName: 'create_booking',
      toolArgs: baseArgs,
      latestUserMessage: 'Haan, book kar do',
      activeConfirmation: baseConfirmation,
    });
    expect(result).toEqual({ allowed: true });
  });

  it('enforces confirmation gate on cancel_booking', () => {
    expect(
      evaluateConfirmationGate({
        toolName: 'cancel_booking',
        toolArgs: { bookingId: 'b-1', confirmCancellation: false },
        latestUserMessage: 'Yes cancel',
        activeConfirmation: null,
      }).allowed,
    ).toBe(false);

    expect(
      evaluateConfirmationGate({
        toolName: 'cancel_booking',
        toolArgs: { bookingId: 'b-1', confirmCancellation: true },
        latestUserMessage: 'What is my status?',
        activeConfirmation: null,
      }).allowed,
    ).toBe(false);

    expect(
      evaluateConfirmationGate({
        toolName: 'cancel_booking',
        toolArgs: { bookingId: 'b-1', confirmCancellation: true },
        latestUserMessage: 'Yes, cancel it',
        activeConfirmation: null,
      }).allowed,
    ).toBe(true);
  });

  it('replaces preview on age edit (reordered keys) and hydrates create_booking({ confirmationId }) while rejecting stale/tampered/unconfirmed calls', () => {
    const syncNode = createPostToolSyncNode({ sandboxMode: true, emit: () => undefined });
    const gateNode = createConfirmationGateNode();
    const futureExpiry = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    const makeState = (overrides: Partial<AgentStateValues>): AgentStateValues => ({
      messages: [],
      ownerUserId: 'user-1',
      userContext: { userId: 'user-1', role: 'USER', email: 'u@test.local', authType: 'jwt' },
      latestUserMessage: 'Yes, confirm booking.',
      activeConfirmation: null,
      pendingPayment: null,
      toolSteps: 1,
      pendingToolCalls: [],
      approvedToolCalls: [],
      gateBlockedCalls: [],
      lastToolResults: [],
      turnInputTokens: 0,
      turnOutputTokens: 0,
      ...overrides,
    });

    // Turn 1 preview (age 32)
    const afterT1 = syncNode(
      makeState({
        lastToolResults: [
          {
            call: { name: 'preview_booking', args: {} },
            latencyMs: 10,
            sanitizedFlag: false,
            blocked: false,
            result: {
              isError: false,
              text: 'preview 1',
              structuredContent: {
                confirmationId: 'conf-age-32',
                expiresAt: futureExpiry,
                totalAmount: '850.00',
                summary: {
                  scheduleId: 'sched-12608',
                  fromStation: { stationId: 'st-sbc' },
                  toStation: { stationId: 'st-mas' },
                },
                seats: [{ seatId: 'seat-1' }],
                passengers: [{ name: 'Rohan Nair', age: 32, gender: 'MALE' }],
              },
            },
          },
        ],
      }),
    );

    // Turn 2 preview (age 65, reordered JSON keys)
    const afterT2 = syncNode(
      makeState({
        activeConfirmation: afterT1.activeConfirmation,
        lastToolResults: [
          {
            call: { name: 'preview_booking', args: {} },
            latencyMs: 10,
            sanitizedFlag: false,
            blocked: false,
            result: {
              isError: false,
              text: 'preview 2',
              structuredContent: {
                confirmationId: 'conf-age-65',
                expiresAt: futureExpiry,
                totalAmount: '850.00',
                summary: {
                  scheduleId: 'sched-12608',
                  fromStation: { stationId: 'st-sbc' },
                  toStation: { stationId: 'st-mas' },
                },
                seats: [{ seatId: 'seat-1' }],
                passengers: [{ age: 65, gender: 'MALE', name: 'Rohan Nair' }],
              },
            },
          },
        ],
      }),
    );

    // Turn 3: model passes ONLY { confirmationId: 'conf-age-65' } -> ALLOWED & hydrated
    const okGate = gateNode(
      makeState({
        activeConfirmation: afterT2.activeConfirmation,
        pendingToolCalls: [{ name: 'create_booking', args: { confirmationId: 'conf-age-65' } }],
        latestUserMessage: 'Yes, confirm booking.',
      }),
    );
    expect(okGate.gateBlockedCalls).toHaveLength(0);
    expect(okGate.approvedToolCalls).toHaveLength(1);
    expect(okGate.approvedToolCalls[0]?.args).toEqual({
      confirmationId: 'conf-age-65',
      scheduleId: 'sched-12608',
      fromStationId: 'st-sbc',
      toStationId: 'st-mas',
      seatIds: ['seat-1'],
      passengers: [{ name: 'Rohan Nair', age: 65, gender: 'MALE' }],
    });

    // Stale Turn 1 confirmationId -> BLOCKED
    const staleGate = gateNode(
      makeState({
        activeConfirmation: afterT2.activeConfirmation,
        pendingToolCalls: [{ name: 'create_booking', args: { confirmationId: 'conf-age-32' } }],
        latestUserMessage: 'Yes, confirm booking.',
      }),
    );
    expect(staleGate.approvedToolCalls).toHaveLength(0);
    expect(staleGate.gateBlockedCalls[0]?.code).toBe(ERROR_CODES.CONFIRMATION_INVALID);

    // Partial/tampered payload -> BLOCKED (no hydration override!)
    const tamperedGate = gateNode(
      makeState({
        activeConfirmation: afterT2.activeConfirmation,
        pendingToolCalls: [
          {
            name: 'create_booking',
            args: {
              confirmationId: 'conf-age-65',
              passengers: [{ name: 'Rohan Nair', age: 18, gender: 'MALE' }],
            },
          },
        ],
        latestUserMessage: 'Yes, confirm booking.',
      }),
    );
    expect(tamperedGate.approvedToolCalls).toHaveLength(0);
    expect(tamperedGate.gateBlockedCalls[0]?.code).toBe(ERROR_CODES.CONFIRMATION_INVALID);

    // Unconfirmed user turn -> BLOCKED
    const unconfirmedGate = gateNode(
      makeState({
        activeConfirmation: afterT2.activeConfirmation,
        pendingToolCalls: [{ name: 'create_booking', args: { confirmationId: 'conf-age-65' } }],
        latestUserMessage: 'Hold on, wait a second',
      }),
    );
    expect(unconfirmedGate.approvedToolCalls).toHaveLength(0);
    expect(unconfirmedGate.gateBlockedCalls[0]?.code).toBe(ERROR_CODES.CONFIRMATION_INVALID);
  });
});
