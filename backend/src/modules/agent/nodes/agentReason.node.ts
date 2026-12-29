import { AIMessage, SystemMessage, type BaseMessage } from '@langchain/core/messages';
import { hasReachedToolStepLimit } from '../guardrails/loop.guard.js';
import type { AgentChatModelLike } from '../llm/bedrock.factory.js';
import { buildAgentSystemPrompt } from '../prompts/prompt.builder.js';
import type { AgentStateValues } from '../state/agent.state.js';
import { accumulateTurnTokens, trimMessagesForModel } from '../state/helpers.js';
import { mapTokenEvent } from '../streaming/eventMapper.js';
import type { AgentSseEventType } from '../streaming/sse.js';

export interface AgentReasonNodeDeps {
  getModel: () => AgentChatModelLike;
  toolBindings: Array<Record<string, unknown>>;
  maxToolSteps: number;
  signal?: AbortSignal;
  emit: (event: AgentSseEventType, data: unknown) => void;
  now?: () => Date;
}

export function createAgentReasonNode(deps: AgentReasonNodeDeps) {
  return async (state: AgentStateValues) => {
    const model = deps.getModel();
    const limitReached = hasReachedToolStepLimit(state.toolSteps, deps.maxToolSteps);

    const systemPrompt = buildAgentSystemPrompt({
      now: deps.now ? deps.now() : new Date(),
      userContext: state.userContext,
      activeConfirmation: state.activeConfirmation,
      toolStepLimitReached: limitReached,
    });

    const messagesForModel: BaseMessage[] = [
      new SystemMessage(systemPrompt),
      ...trimMessagesForModel(state.messages),
    ];

    // AWS Bedrock Converse requires toolConfig to stay defined whenever message
    // history contains toolUse/toolResult blocks, even on the final synthesis turn.
    const response = await model.invokeWithTools({
      messages: messagesForModel,
      tools: deps.toolBindings,
      ...(deps.signal ? { signal: deps.signal } : {}),
      onToken: (token) => {
        const evt = mapTokenEvent(token);
        deps.emit(evt.event, evt.data);
      },
    });

    const aiMessage = limitReached
      ? new AIMessage({
          content:
            response.text ||
            'I gathered the available options above. Let me know which train you prefer so I can prepare a booking preview.',
        })
      : response.rawMessage instanceof AIMessage
        ? response.rawMessage
        : new AIMessage({
            content: response.text,
            ...(response.toolCalls.length > 0
              ? {
                  tool_calls: response.toolCalls.map((tc, idx) => ({
                    id: tc.id ?? `call_${state.toolSteps}_${idx}`,
                    name: tc.name,
                    args: tc.args,
                    type: 'tool_call' as const,
                  })),
                }
              : {}),
          });

    return {
      messages: [aiMessage],
      pendingToolCalls: limitReached ? [] : response.toolCalls,
      ...accumulateTurnTokens(
        { inputTokens: state.turnInputTokens, outputTokens: state.turnOutputTokens },
        { inputTokens: response.inputTokens, outputTokens: response.outputTokens },
      ),
    };
  };
}
