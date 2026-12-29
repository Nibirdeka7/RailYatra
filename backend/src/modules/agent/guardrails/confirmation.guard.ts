import { ERROR_CODES } from '../../../shared/errors.js';
import type { ActiveConfirmationRecord } from '../state/agent.state.js';

export type ConfirmationGateDecision =
  | { allowed: true }
  | { allowed: false; code: string; reason: string; recovery: string };

const NEGATION_PATTERN =
  /\b(?:no|nope|nah|nahi|mat|don'?t|do\s+not|stop|wait|ruko|hold\s+on|never|abort)\b/i;

const BOOKING_AFFIRMATIVE_PATTERN =
  /\b(?:yes|yeah|yep|confirm(?:ed)?|proceed|go\s+ahead|book\s+it|book\s+kar\s*do|book\s+kardo|kar\s*do|kardo|haan|haa|han|ha|pakka|theek\s+hai|ok\s+(?:book|confirm|proceed|go\s+ahead)|sure\s+(?:book|confirm|proceed))\b/i;

const CANCEL_AFFIRMATIVE_PATTERN =
  /\b(?:yes|yeah|yep|confirm(?:ed)?|proceed|go\s+ahead|cancel\s+it|cancel\s+kar\s*do|cancel\s+kardo|haan|haa|han|ha|pakka|ok\s+(?:cancel|confirm))\b/i;

/**
 * Checks whether the latest user message is an explicit affirmative confirmation
 * (English + Hinglish), rejecting negations such as "no", "don't book", "mat karo", or "nahi".
 */
export function isExplicitAffirmative(
  userMessage: string,
  intent: 'booking' | 'cancel',
): boolean {
  const trimmed = userMessage.trim();
  if (trimmed.length === 0 || trimmed.endsWith('?')) {
    return false;
  }

  if (intent === 'booking') {
    if (/\b(?:don'?t|do\s+not|mat|nahi|no)\b.{0,20}\b(?:book|confirm|proceed)\b/i.test(trimmed)) {
      return false;
    }
    if (NEGATION_PATTERN.test(trimmed)) {
      return false;
    }
    return BOOKING_AFFIRMATIVE_PATTERN.test(trimmed);
  }

  if (/\b(?:don'?t|do\s+not|mat|nahi|no)\b.{0,20}\bcancel\b/i.test(trimmed)) {
    return false;
  }
  if (NEGATION_PATTERN.test(trimmed)) {
    return false;
  }
  return CANCEL_AFFIRMATIVE_PATTERN.test(trimmed);
}

function normalizePassengers(
  value: unknown,
): Array<{ name: string; age: number; gender: string }> | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const result: Array<{ name: string; age: number; gender: string }> = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) {
      return null;
    }
    const rec = item as Record<string, unknown>;
    if (
      typeof rec['name'] !== 'string' ||
      typeof rec['age'] !== 'number' ||
      typeof rec['gender'] !== 'string'
    ) {
      return null;
    }
    result.push({
      name: rec['name'].trim(),
      age: rec['age'],
      gender: rec['gender'],
    });
  }
  return result;
}

export function doesBookingPayloadMatch(
  active: ActiveConfirmationRecord,
  args: Record<string, unknown>,
): boolean {
  if (
    args['scheduleId'] !== active.scheduleId ||
    args['fromStationId'] !== active.fromStationId ||
    args['toStationId'] !== active.toStationId
  ) {
    return false;
  }

  const argSeats = args['seatIds'];
  if (!Array.isArray(argSeats) || argSeats.length !== active.seatIds.length) {
    return false;
  }
  const sortedArgSeats = [...argSeats.map(String)].sort();
  const sortedActiveSeats = [...active.seatIds].sort();
  for (let i = 0; i < sortedActiveSeats.length; i++) {
    if (sortedArgSeats[i] !== sortedActiveSeats[i]) {
      return false;
    }
  }

  const argPassengers = normalizePassengers(args['passengers']);
  if (!argPassengers || argPassengers.length !== active.passengers.length) {
    return false;
  }
  for (let i = 0; i < argPassengers.length; i++) {
    const a = argPassengers[i]!;
    const b = active.passengers[i]!;
    if (a.name !== b.name.trim() || a.age !== b.age || a.gender !== b.gender) {
      return false;
    }
  }

  return true;
}

export function isConfirmationExpired(
  active: ActiveConfirmationRecord,
  nowMs: number = Date.now(),
): boolean {
  return new Date(active.expiresAt).getTime() <= nowMs;
}

/**
 * Deterministic code-level confirmation gate enforced before executing mutating MCP tools.
 * Never relies solely on the system prompt.
 */
export function evaluateConfirmationGate(params: {
  toolName: string;
  toolArgs: Record<string, unknown>;
  latestUserMessage: string;
  activeConfirmation: ActiveConfirmationRecord | null;
  nowMs?: number;
}): ConfirmationGateDecision {
  const nowMs = params.nowMs ?? Date.now();

  if (params.toolName === 'create_booking') {
    const active = params.activeConfirmation;
    if (!active) {
      return {
        allowed: false,
        code: ERROR_CODES.CONFIRMATION_INVALID,
        reason: 'create_booking blocked: no active preview_booking confirmation exists in this conversation.',
        recovery: 'Call preview_booking first, show the itemized summary to the user, and wait for explicit confirmation.',
      };
    }

    if (active.used) {
      return {
        allowed: false,
        code: ERROR_CODES.CONFIRMATION_INVALID,
        reason: 'create_booking blocked: the active confirmationId has already been used.',
        recovery: 'Call preview_booking again for a new booking attempt.',
      };
    }

    if (isConfirmationExpired(active, nowMs)) {
      return {
        allowed: false,
        code: ERROR_CODES.CONFIRMATION_EXPIRED,
        reason: 'create_booking blocked: the active confirmationId has expired.',
        recovery: 'Call preview_booking again to mint a fresh 5-minute confirmationId and ask the user to confirm.',
      };
    }

    if (params.toolArgs['confirmationId'] !== active.confirmationId) {
      return {
        allowed: false,
        code: ERROR_CODES.CONFIRMATION_INVALID,
        reason: 'create_booking blocked: confirmationId does not match the active preview.',
        recovery: 'Use the exact confirmationId from the latest preview_booking result.',
      };
    }

    if (!doesBookingPayloadMatch(active, params.toolArgs)) {
      return {
        allowed: false,
        code: ERROR_CODES.CONFIRMATION_INVALID,
        reason: 'create_booking blocked: booking parameters differ from the previewed confirmation.',
        recovery: 'Call preview_booking again with the updated details and get user confirmation.',
      };
    }

    if (!isExplicitAffirmative(params.latestUserMessage, 'booking')) {
      return {
        allowed: false,
        code: ERROR_CODES.CONFIRMATION_INVALID,
        reason: 'create_booking blocked: latest user message is not an explicit affirmative confirmation.',
        recovery: 'Present the booking summary and ask the user to explicitly confirm (e.g., "Yes, confirm booking" / "Haan, book kar do").',
      };
    }

    return { allowed: true };
  }

  if (params.toolName === 'cancel_booking') {
    if (params.toolArgs['confirmCancellation'] !== true) {
      return {
        allowed: false,
        code: ERROR_CODES.CONFIRMATION_INVALID,
        reason: 'cancel_booking blocked: confirmCancellation must be true.',
        recovery: 'Ask the user to confirm cancellation first, then retry with confirmCancellation: true.',
      };
    }

    if (!isExplicitAffirmative(params.latestUserMessage, 'cancel')) {
      return {
        allowed: false,
        code: ERROR_CODES.CONFIRMATION_INVALID,
        reason: 'cancel_booking blocked: latest user message does not explicitly confirm cancellation.',
        recovery: 'Confirm with the user before cancelling their booking.',
      };
    }

    return { allowed: true };
  }

  return { allowed: true };
}
