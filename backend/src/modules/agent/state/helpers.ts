import { ToolMessage, type BaseMessage } from '@langchain/core/messages';

export const DEFAULT_MAX_MODEL_MESSAGES = 40;

/**
 * Compacts superseded `get_available_seats` raw seat arrays in older `ToolMessage`s
 * once a subsequent `preview_booking` call has succeeded, reducing multi-turn input tokens
 * without touching `preview_ready`, active `confirmationId`, or `booking_confirmations`.
 */
export function compactSupersededSeatMessages(messages: BaseMessage[]): BaseMessage[] {
  let latestPreviewToolIdx = -1;
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i];
    if (!msg || msg.getType() !== 'tool') continue;
    const text = typeof msg.content === 'string' ? msg.content : '';
    if (text.includes('"confirmationId"') || text.includes('"pnr"')) {
      latestPreviewToolIdx = i;
    }
  }

  if (latestPreviewToolIdx === -1) {
    return messages;
  }

  return messages.map((msg, idx) => {
    if (idx >= latestPreviewToolIdx || msg.getType() !== 'tool' || typeof msg.content !== 'string') {
      return msg;
    }
    if (!msg.content.includes('"seats"') || !msg.content.includes('"scheduleId"')) {
      return msg;
    }
    try {
      const parsed = JSON.parse(msg.content) as Record<string, unknown>;
      const seats = parsed['seats'];
      if (!Array.isArray(seats) || seats.length <= 4) {
        return msg;
      }
      const compacted = {
        scheduleId: parsed['scheduleId'],
        fromSeq: parsed['fromSeq'],
        toSeq: parsed['toSeq'],
        totalSeats: parsed['totalSeats'],
        availableCount: parsed['availableCount'],
        seatsCompacted: true,
        seatCountOmitted: seats.length,
        note: 'Detailed seat list omitted after preview_booking succeeded; call get_available_seats again if needed.',
      };
      const toolCallId = (msg as ToolMessage).tool_call_id;
      return new ToolMessage({
        content: JSON.stringify(compacted),
        tool_call_id: toolCallId,
      });
    } catch {
      return msg;
    }
  });
}

/**
 * Returns a trimmed slice of recent conversation messages while preserving
 * the leading system/human context and avoiding dangling tool messages.
 */
export function trimMessagesForModel(
  messages: BaseMessage[],
  maxMessages = DEFAULT_MAX_MODEL_MESSAGES,
): BaseMessage[] {
  const sliced =
    messages.length <= maxMessages
      ? messages
      : (() => {
          let startIndex = messages.length - maxMessages;
          while (startIndex < messages.length) {
            const candidate = messages[startIndex];
            if (candidate && candidate.getType() !== 'tool') {
              break;
            }
            startIndex++;
          }
          return messages.slice(startIndex);
        })();

  return compactSupersededSeatMessages(sliced);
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
