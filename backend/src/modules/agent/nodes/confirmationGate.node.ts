import { evaluateConfirmationGate } from '../guardrails/confirmation.guard.js';
import type {
  ActiveConfirmationRecord,
  AgentStateValues,
  AgentToolCall,
  GateBlockedTrace,
} from '../state/agent.state.js';

export interface ConfirmationGateNodeDeps {
  nowMs?: () => number;
}

const BOOKING_PAYLOAD_KEYS = [
  'scheduleId',
  'fromStationId',
  'toStationId',
  'seatIds',
  'passengers',
] as const;

/**
 * When the model calls `create_booking` with only `{ confirmationId }` (omitting all 5
 * canonical payload fields), hydrate them from the verified server-side `activeConfirmation`.
 * If any payload field IS provided, leave it untouched so `evaluateConfirmationGate` rejects
 * partial or tampered overrides strictly.
 */
function hydrateBookingArgsFromPreview(
  call: AgentToolCall,
  active: ActiveConfirmationRecord | null,
): AgentToolCall {
  if (call.name !== 'create_booking' || !active) {
    return call;
  }

  const hasAnyPayloadField = BOOKING_PAYLOAD_KEYS.some((key) => call.args[key] !== undefined);
  if (hasAnyPayloadField) {
    return call;
  }

  return {
    ...call,
    args: {
      ...call.args,
      scheduleId: active.scheduleId,
      fromStationId: active.fromStationId,
      toStationId: active.toStationId,
      seatIds: [...active.seatIds],
      passengers: active.passengers.map((p) => ({
        name: p.name.trim(),
        age: p.age,
        gender: p.gender,
      })),
    },
  };
}

export function createConfirmationGateNode(deps: ConfirmationGateNodeDeps = {}) {
  return (state: AgentStateValues) => {
    const approved: AgentToolCall[] = [];
    const blocked: GateBlockedTrace[] = [];
    const nowMs = deps.nowMs ? deps.nowMs() : Date.now();

    for (const rawCall of state.pendingToolCalls) {
      const call = hydrateBookingArgsFromPreview(rawCall, state.activeConfirmation);
      const decision = evaluateConfirmationGate({
        toolName: call.name,
        toolArgs: call.args,
        latestUserMessage: state.latestUserMessage,
        activeConfirmation: state.activeConfirmation,
        nowMs,
      });

      if (decision.allowed) {
        approved.push(call);
      } else {
        blocked.push({
          call: rawCall,
          code: decision.code,
          reason: decision.reason,
          recovery: decision.recovery,
        });
      }
    }

    return {
      approvedToolCalls: approved,
      gateBlockedCalls: blocked,
    };
  };
}
