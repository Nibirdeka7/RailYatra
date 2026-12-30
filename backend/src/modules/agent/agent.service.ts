import { AIMessage, HumanMessage } from '@langchain/core/messages';
import type { BaseCheckpointSaver } from '@langchain/langgraph';
import { env } from '../../config/env.js';
import { isSandboxEnabled } from '../payment/gateways/gateway.factory.js';
import { buildAgentGraph } from './graph.js';
import { computeRecursionLimit, MAX_TOOL_STEPS } from './guardrails/loop.guard.js';
import {
  getChatModel,
  logTurnUsage,
  type AgentChatModelLike,
} from './llm/bedrock.factory.js';
import { buildUsageRecord, extractTextContent, type TokenUsage } from './llm/pricing.js';
import type { AgentMcpSession } from './mcp/mcpClient.js';
import { ensureCheckpointerSetup } from './persistence/checkpointer.js';
import {
  loadOwnedConversationHistory,
  type ConversationHistoryDto,
} from './persistence/threadAccess.js';
import type {
  ActiveConfirmationRecord,
  AgentUserContext,
  GateBlockedTrace,
} from './state/agent.state.js';
import { mapUsageEvent } from './streaming/eventMapper.js';
import type { AgentSseEventType } from './streaming/sse.js';
import { stripThinkingTags } from './streaming/thinkingStripper.js';

export interface RunAgentTurnParams {
  conversationId: string;
  userContext: AgentUserContext;
  userMessage: string;
  mcpSession: AgentMcpSession;
  model?: AgentChatModelLike;
  checkpointer?: BaseCheckpointSaver;
  signal?: AbortSignal;
  correlationId?: string;
  maxToolSteps?: number;
  events?: {
    onEvent?: (event: AgentSseEventType, data: unknown) => void;
  };
}

export interface RunAgentTurnResult {
  conversationId: string;
  reply: string;
  toolSteps: number;
  usage: TokenUsage;
  activeConfirmation: ActiveConfirmationRecord | null;
  blockedTools: GateBlockedTrace[];
}

export async function runAgentTurn(params: RunAgentTurnParams): Promise<RunAgentTurnResult> {
  const model = params.model ?? getChatModel();
  const checkpointer = params.checkpointer ?? (await ensureCheckpointerSetup());
  const mcpTools = await params.mcpSession.listTools();
  const maxToolSteps = params.maxToolSteps ?? MAX_TOOL_STEPS;
  const emit = (event: AgentSseEventType, data: unknown) => {
    params.events?.onEvent?.(event, data);
  };

  const graph = buildAgentGraph({
    getModel: () => model,
    getMcpSession: () => params.mcpSession,
    mcpTools,
    checkpointer,
    userContext: params.userContext,
    sandboxMode: env.PAYMENT_GATEWAY === 'sandbox' && isSandboxEnabled(),
    ...(params.signal ? { signal: params.signal } : {}),
    ...(params.correlationId ? { correlationId: params.correlationId } : {}),
    maxToolSteps,
    emit,
  });

  const threadConfig = {
    configurable: {
      thread_id: params.conversationId,
    },
    recursionLimit: computeRecursionLimit(maxToolSteps),
  };

  let finalState;
  try {
    finalState = await graph.invoke(
      {
        messages: [new HumanMessage(params.userMessage)],
      },
      threadConfig,
    );
  } catch (err) {
    // Preserve checkpointed HumanMessage + completed ToolMessages cleanly so the next turn
    // keeps full context and valid message alternation even if final synthesis timed out.
    if (!params.signal?.aborted) {
      try {
        const snapshot = await graph.getState(threadConfig);
        const existingMessages = (snapshot.values as { messages?: Array<{ getType: () => string }> })?.messages ?? [];
        const lastType = existingMessages.at(-1)?.getType();
        if (lastType === 'tool') {
          await graph.updateState(threadConfig, {
            messages: [
              new AIMessage(
                'I ran the requested search above, but the response timed out before finishing. Ask me to continue or adjust your search.',
              ),
            ],
          });
        }
      } catch {
        // Keep original error intact if checkpoint inspection fails
      }
    }
    throw err;
  }

  const lastAiMessage = [...finalState.messages].reverse().find((m) => m.getType() === 'ai');
  const reply = lastAiMessage ? stripThinkingTags(extractTextContent(lastAiMessage.content)) : '';
  const usage = buildUsageRecord(
    model.modelId,
    finalState.turnInputTokens,
    finalState.turnOutputTokens,
  );

  logTurnUsage({
    conversationId: params.conversationId,
    userId: params.userContext.userId,
    modelId: model.modelId,
    usage,
    ...(params.correlationId ? { correlationId: params.correlationId } : {}),
  });

  const usageEvt = mapUsageEvent(usage);
  emit(usageEvt.event, usageEvt.data);

  return {
    conversationId: params.conversationId,
    reply,
    toolSteps: finalState.toolSteps,
    usage,
    activeConfirmation: finalState.activeConfirmation,
    blockedTools: finalState.gateBlockedCalls,
  };
}

export async function getConversationHistory(
  conversationId: string,
  userId: string,
): Promise<ConversationHistoryDto> {
  return loadOwnedConversationHistory(conversationId, userId);
}
