import type { BaseMessage } from '@langchain/core/messages';
import { ERROR_CODES, ForbiddenError, NotFoundError } from '../../../shared/errors.js';
import { extractTextContent } from '../llm/pricing.js';
import type { ActiveConfirmationRecord } from '../state/agent.state.js';
import { ensureCheckpointerSetup, getCheckpointer } from './checkpointer.js';

export interface ConversationMessageDto {
  role: 'user' | 'assistant';
  content: string;
}

export interface ConversationHistoryDto {
  conversationId: string;
  messages: ConversationMessageDto[];
  activeConfirmation: ActiveConfirmationRecord | null;
}

export function assertThreadOwnership(ownerUserId: unknown, requestingUserId: string): void {
  if (typeof ownerUserId === 'string' && ownerUserId.length > 0 && ownerUserId !== requestingUserId) {
    throw new ForbiddenError('Conversation belongs to another user', ERROR_CODES.FORBIDDEN);
  }
}

export function mapCheckpointMessagesToDto(rawMessages: unknown): ConversationMessageDto[] {
  if (!Array.isArray(rawMessages)) {
    return [];
  }

  return (rawMessages as BaseMessage[])
    .filter((m) => {
      const type = typeof m.getType === 'function' ? m.getType() : '';
      return type === 'human' || type === 'ai';
    })
    .map((m) => ({
      role: m.getType() === 'human' ? ('user' as const) : ('assistant' as const),
      content: extractTextContent(m.content),
    }))
    .filter((m) => m.content.length > 0);
}

export async function loadOwnedConversationHistory(
  conversationId: string,
  userId: string,
): Promise<ConversationHistoryDto> {
  const checkpointer = await ensureCheckpointerSetup().catch(() => getCheckpointer());
  const tuple = await checkpointer.getTuple({
    configurable: { thread_id: conversationId },
  });

  if (!tuple) {
    throw new NotFoundError('Conversation not found', ERROR_CODES.NOT_FOUND);
  }

  const values = tuple.checkpoint.channel_values as {
    ownerUserId?: unknown;
    messages?: unknown;
    activeConfirmation?: unknown;
  };

  assertThreadOwnership(values.ownerUserId, userId);

  return {
    conversationId,
    messages: mapCheckpointMessagesToDto(values.messages),
    activeConfirmation: (values.activeConfirmation as ActiveConfirmationRecord | null) ?? null,
  };
}
