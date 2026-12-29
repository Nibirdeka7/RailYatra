import type { BaseMessage } from '@langchain/core/messages';

export const DEFAULT_MAX_MODEL_MESSAGES = 40;

/**
 * Returns a trimmed slice of recent conversation messages while preserving
 * the leading system/human context and avoiding dangling tool messages.
 */
export function trimMessagesForModel(
  messages: BaseMessage[],
  maxMessages = DEFAULT_MAX_MODEL_MESSAGES,
): BaseMessage[] {
  if (messages.length <= maxMessages) {
    return messages;
  }

  let startIndex = messages.length - maxMessages;
  while (startIndex < messages.length) {
    const candidate = messages[startIndex];
    if (candidate && candidate.getType() !== 'tool') {
      break;
    }
    startIndex++;
  }

  return messages.slice(startIndex);
}

/**
 * Returns the standard per-turn counter reset applied inside `loadContext`.
 */
export function createTurnResetUpdate() {
  return {
    toolSteps: 0,
    pendingToolCalls: [],
    approvedToolCalls: [],
    gateBlockedCalls: [],
    lastToolResults: [],
    turnInputTokens: 0,
    turnOutputTokens: 0,
    pendingPayment: null,
  };
}

/**
 * Pure token accumulation helper across multiple model reasoning steps in a single turn.
 */
export function accumulateTurnTokens(
  current: { inputTokens: number; outputTokens: number },
  delta: { inputTokens: number; outputTokens: number },
): { turnInputTokens: number; turnOutputTokens: number } {
  return {
    turnInputTokens: current.inputTokens + delta.inputTokens,
    turnOutputTokens: current.outputTokens + delta.outputTokens,
  };
}
