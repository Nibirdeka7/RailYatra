import { END } from '@langchain/langgraph';
import { describe, expect, it } from 'vitest';
import {
  routeAfterConfirmationGate,
  routeAfterReason,
  routeAfterTools,
} from '../../../src/modules/agent/edges/agent.edges.js';
import type { AgentStateValues } from '../../../src/modules/agent/state/agent.state.js';

function makeState(overrides: Partial<AgentStateValues> = {}): AgentStateValues {
  return {
    messages: [],
    ownerUserId: 'u-1',
    userContext: { userId: 'u-1' },
    latestUserMessage: '',
    activeConfirmation: null,
    pendingPayment: null,
    toolSteps: 0,
    pendingToolCalls: [],
    approvedToolCalls: [],
    gateBlockedCalls: [],
    lastToolResults: [],
    turnInputTokens: 0,
    turnOutputTokens: 0,
    ...overrides,
  };
}

describe('agent conditional edges', () => {
  it('routes to confirmationGate when pending tool calls exist under step limit', () => {
    expect(
      routeAfterReason(
        makeState({
          toolSteps: 2,
          pendingToolCalls: [{ name: 'search_trains', args: {} }],
        }),
        6,
      ),
    ).toBe('confirmationGate');
  });

  it('routes to END when no pending tool calls or step limit reached', () => {
    expect(routeAfterReason(makeState(), 6)).toBe(END);
    expect(
      routeAfterReason(
        makeState({
          toolSteps: 6,
          pendingToolCalls: [{ name: 'search_trains', args: {} }],
        }),
        6,
      ),
    ).toBe(END);
  });

  it('routes after confirmationGate to mcpToolExecutor when approved or blocked calls exist', () => {
    expect(routeAfterConfirmationGate(makeState())).toBe('agentReason');
    expect(
      routeAfterConfirmationGate(
        makeState({ approvedToolCalls: [{ name: 'search_trains', args: {} }] }),
      ),
    ).toBe('mcpToolExecutor');
    expect(
      routeAfterConfirmationGate(
        makeState({
          gateBlockedCalls: [
            {
              call: { name: 'create_booking', args: {} },
              code: 'CONFIRMATION_INVALID',
              reason: 'blocked',
              recovery: 'preview first',
            },
          ],
        }),
      ),
    ).toBe('mcpToolExecutor');
  });

  it('routes after tools to agentReason up to maxToolSteps and END past limit', () => {
    expect(routeAfterTools(makeState({ toolSteps: 6 }), 6)).toBe('agentReason');
    expect(routeAfterTools(makeState({ toolSteps: 7 }), 6)).toBe(END);
  });
});
