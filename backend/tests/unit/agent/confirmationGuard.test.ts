import { describe, expect, it } from 'vitest';
import {
  evaluateConfirmationGate,
  isExplicitAffirmative,
} from '../../../src/modules/agent/guardrails/index.js';
import type { ActiveConfirmationRecord } from '../../../src/modules/agent/state/agent.state.js';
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
});
