import { apiClient } from './client';
import { streamSse, type ParsedSseEvent } from './sse';
import type { ChatHistoryResponse } from '../types/api';

export const chatApi = {
  streamTurn: async (params: {
    message: string;
    conversationId?: string | null;
    signal: AbortSignal;
    onEvent: (evt: ParsedSseEvent) => void;
  }) => {
    await streamSse({
      path: '/chat',
      method: 'POST',
      body: {
        message: params.message,
        ...(params.conversationId ? { conversationId: params.conversationId } : {}),
      },
      signal: params.signal,
      onEvent: params.onEvent,
    });
  },

  getHistory: async (conversationId: string) => {
    const { data } = await apiClient.get<{ data: ChatHistoryResponse }>(`/chat/${conversationId}`);
    return data.data;
  },
};
