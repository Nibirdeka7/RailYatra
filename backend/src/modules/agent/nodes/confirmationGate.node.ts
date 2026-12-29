import { evaluateConfirmationGate } from '../guardrails/confirmation.guard.js';
import type {
  AgentStateValues,
  AgentToolCall,
  GateBlockedTrace,
} from '../state/agent.state.js';

export interface ConfirmationGateNodeDeps {
  nowMs?: () => number;
}

export function createConfirmationGateNode(deps: ConfirmationGateNodeDeps = {}) {
  return (state: AgentStateValues) => {
    const approved: AgentToolCall[] = [];
    const blocked: GateBlockedTrace[] = [];
    const nowMs = deps.nowMs ? deps.nowMs() : Date.now();

    for (const call of state.pendingToolCalls) {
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
          call,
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
