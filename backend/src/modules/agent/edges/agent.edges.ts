import { END } from '@langchain/langgraph';
import { hasReachedToolStepLimit, MAX_TOOL_STEPS } from '../guardrails/loop.guard.js';
import type { AgentStateValues } from '../state/agent.state.js';

export function routeAfterReason(
  state: AgentStateValues,
  maxToolSteps = MAX_TOOL_STEPS,
): 'confirmationGate' | typeof END {
  if (state.pendingToolCalls.length > 0 && !hasReachedToolStepLimit(state.toolSteps, maxToolSteps)) {
    return 'confirmationGate';
  }
  return END;
}

export function routeAfterConfirmationGate(
  state: AgentStateValues,
): 'mcpToolExecutor' | 'agentReason' {
  if (state.approvedToolCalls.length > 0 || state.gateBlockedCalls.length > 0) {
    return 'mcpToolExecutor';
  }
  return 'agentReason';
}

export function routeAfterTools(
  state: AgentStateValues,
  maxToolSteps = MAX_TOOL_STEPS,
): 'agentReason' | typeof END {
  return state.toolSteps <= maxToolSteps ? 'agentReason' : END;
}
