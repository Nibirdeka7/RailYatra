import { extractTextContent } from '../llm/pricing.js';
import { assertThreadOwnership } from '../persistence/threadAccess.js';
import type { AgentStateValues, AgentUserContext } from '../state/agent.state.js';
import { createTurnResetUpdate } from '../state/helpers.js';

export interface LoadContextNodeDeps {
  userContext: AgentUserContext;
}

export function createLoadContextNode(deps: LoadContextNodeDeps) {
  return (state: AgentStateValues) => {
    assertThreadOwnership(state.ownerUserId, deps.userContext.userId);

    const latestHuman = [...state.messages].reverse().find((m) => m.getType() === 'human');
    const latestUserMessage = latestHuman ? extractTextContent(latestHuman.content) : '';

    return {
      ownerUserId: deps.userContext.userId,
      userContext: deps.userContext,
      latestUserMessage,
      ...createTurnResetUpdate(),
    };
  };
}
