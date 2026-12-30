import { END, START, StateGraph, type BaseCheckpointSaver } from '@langchain/langgraph';
import { routeAfterConfirmationGate, routeAfterReason, routeAfterTools } from './edges/agent.edges.js';
import { MAX_TOOL_STEPS } from './guardrails/loop.guard.js';
import type { AgentChatModelLike } from './llm/bedrock.factory.js';
import type { AgentMcpSession, AgentMcpToolDef } from './mcp/mcpClient.js';
import { toModelToolBindings } from './mcp/toolAdapter.js';
import {
  createAgentReasonNode,
  createConfirmationGateNode,
  createLoadContextNode,
  createMcpToolExecutorNode,
  createPostToolSyncNode,
} from './nodes/index.js';
import { AgentState, type AgentUserContext } from './state/agent.state.js';
import type { AgentSseEventType } from './streaming/sse.js';

export interface BuildAgentGraphDeps {
  getModel: () => AgentChatModelLike;
  getMcpSession: () => AgentMcpSession;
  mcpTools: AgentMcpToolDef[];
  checkpointer: BaseCheckpointSaver;
  userContext: AgentUserContext;
  sandboxMode: boolean;
  signal?: AbortSignal;
  correlationId?: string;
  maxToolSteps?: number;
  emit: (event: AgentSseEventType, data: unknown) => void;
}

/**
 * Pure declarative StateGraph wiring: registers nodes, conditional edges, and checkpointer only.
 */
export function buildAgentGraph(deps: BuildAgentGraphDeps) {
  const maxToolSteps = deps.maxToolSteps ?? MAX_TOOL_STEPS;
  const toolBindings = toModelToolBindings(deps.mcpTools);

  return new StateGraph(AgentState)
    .addNode('loadContext', createLoadContextNode({ userContext: deps.userContext }))
    .addNode(
      'agentReason',
      createAgentReasonNode({
        getModel: deps.getModel,
        toolBindings,
        maxToolSteps,
        ...(deps.signal ? { signal: deps.signal } : {}),
        emit: deps.emit,
      }),
    )
    .addNode('confirmationGate', createConfirmationGateNode())
    .addNode(
      'mcpToolExecutor',
      createMcpToolExecutorNode({
        getMcpSession: deps.getMcpSession,
        maxToolSteps,
        ...(deps.correlationId ? { correlationId: deps.correlationId } : {}),
        emit: deps.emit,
      }),
    )
    .addNode('postToolSync', createPostToolSyncNode({ sandboxMode: deps.sandboxMode, emit: deps.emit }))
    .addEdge(START, 'loadContext')
    .addEdge('loadContext', 'agentReason')
    .addConditionalEdges('agentReason', (s) => routeAfterReason(s, maxToolSteps), ['confirmationGate', END])
    .addConditionalEdges('confirmationGate', routeAfterConfirmationGate, ['mcpToolExecutor', 'agentReason'])
    .addConditionalEdges('mcpToolExecutor', (s) => (routeAfterTools(s, maxToolSteps) === END ? END : 'postToolSync'), [
      'postToolSync',
      END,
    ])
    .addEdge('postToolSync', 'agentReason')
    .compile({ checkpointer: deps.checkpointer });
}
