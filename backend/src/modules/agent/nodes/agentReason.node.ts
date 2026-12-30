import { AIMessage, SystemMessage, type BaseMessage } from '@langchain/core/messages';
import { hasReachedToolStepLimit } from '../guardrails/loop.guard.js';
import type { AgentChatModelLike } from '../llm/bedrock.factory.js';
import { buildAgentSystemPrompt } from '../prompts/prompt.builder.js';
import type { AgentStateValues } from '../state/agent.state.js';
import { accumulateTurnTokens, trimMessagesForModel } from '../state/helpers.js';
import { mapTokenEvent } from '../streaming/eventMapper.js';
import type { AgentSseEventType } from '../streaming/sse.js';
import {
  StreamingThinkingStripper,
  stripThinkingTags,
} from '../streaming/thinkingStripper.js';

export interface AgentReasonNodeDeps {
  getModel: () => AgentChatModelLike;
  toolBindings: Array<Record<string, unknown>>;
  maxToolSteps: number;
  signal?: AbortSignal;
  emit: (event: AgentSseEventType, data: unknown) => void;
  now?: () => Date;
}

function sanitizeAiMessageContent(message: AIMessage): AIMessage {
  if (typeof message.content === 'string') {
    const cleaned = stripThinkingTags(message.content);
    if (cleaned === message.content) {
      return message;
    }
    return new AIMessage({
      content: cleaned,
      ...(message.tool_calls && message.tool_calls.length > 0
        ? { tool_calls: message.tool_calls }
        : {}),
      ...(message.id ? { id: message.id } : {}),
    });
  }

  if (!Array.isArray(message.content)) {
    return message;
  }

  const cleanedBlocks = message.content
    .map((block) => {
      if (typeof block === 'string') {
        return { type: 'text' as const, text: stripThinkingTags(block) };
      }
      if (
        typeof block === 'object' &&
        block !== null &&
        'type' in block &&
        block.type === 'text' &&
        'text' in block &&
        typeof block.text === 'string'
      ) {
        return { ...block, text: stripThinkingTags(block.text) };
      }
      return block;
    })
    .filter((block) => {
      if (
        typeof block === 'object' &&
        block !== null &&
        'type' in block &&
        block.type === 'text' &&
        'text' in block &&
        typeof block.text === 'string'
      ) {
        return block.text.length > 0;
      }
      return true;
    });

  return new AIMessage({
    content: cleanedBlocks,
    ...(message.tool_calls && message.tool_calls.length > 0
      ? { tool_calls: message.tool_calls }
      : {}),
    ...(message.id ? { id: message.id } : {}),
  });
}

export function createAgentReasonNode(deps: AgentReasonNodeDeps) {
  return async (state: AgentStateValues) => {
    const model = deps.getModel();
    const limitReached = hasReachedToolStepLimit(state.toolSteps, deps.maxToolSteps);
    const stripper = new StreamingThinkingStripper();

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
        const visible = stripper.push(token);
        if (visible.length > 0) {
          const evt = mapTokenEvent(visible);
          deps.emit(evt.event, evt.data);
        }
      },
    });

    const remainder = stripper.flush();
    if (remainder.length > 0) {
      const evt = mapTokenEvent(remainder);
      deps.emit(evt.event, evt.data);
    }

    const cleanedText = stripThinkingTags(response.text);
    const aiMessage = limitReached
      ? new AIMessage({
          content:
            cleanedText ||
            'I gathered the available options above. Let me know which train you prefer so I can prepare a booking preview.',
        })
      : response.rawMessage instanceof AIMessage
        ? sanitizeAiMessageContent(response.rawMessage)
        : new AIMessage({
            content: cleanedText,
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
