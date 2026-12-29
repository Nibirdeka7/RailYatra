import { create } from 'zustand';
import { streamSse } from '../api/sseClient';

export interface ToolTraceItem {
  id: string;
  name: string;
  args: Record<string, unknown>;
  latencyMs?: number;
  sanitizedFlag?: boolean;
  blocked?: boolean;
  isError?: boolean;
  errorCode?: string;
  reason?: string;
}

export interface PreviewArtifact {
  confirmationId: string;
  expiresAt: string;
  totalAmount: string;
  currency: string;
  summary: {
    trainNumber: string;
    trainName: string;
    departureDate: string;
    fromStation: { name: string; code: string };
    toStation: { name: string; code: string };
  };
  seats: Array<{
    seatId: string;
    seatNumber: number;
    seatType: string;
    price: string;
    passengerName: string;
  }>;
  seniorBerthSuggestions?: Array<{ seatNumber: number; seatType: string }>;
}

export interface PaymentReadyArtifact {
  bookingId: string;
  pnr: string;
  amount: string;
  currency: string;
  lockExpiresAt: string;
  razorpayOrderId: string | null;
  paymentLinkUrl: string | null;
  webUrl: string | null;
  sandboxMode: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolTraces?: ToolTraceItem[];
  preview?: PreviewArtifact;
  paymentReady?: PaymentReadyArtifact;
}

interface ChatStoreState {
  drawerOpen: boolean;
  conversationId: string | null;
  messages: ChatMessage[];
  isStreaming: boolean;
  error: string | null;
  abortController: AbortController | null;
  setDrawerOpen: (open: boolean) => void;
  resetConversation: () => void;
  sendMessage: (message: string) => Promise<void>;
  stopStreaming: () => void;
}

export const useChatStore = create<ChatStoreState>((set, get) => ({
  drawerOpen: false,
  conversationId: null,
  messages: [],
  isStreaming: false,
  error: null,
  abortController: null,

  setDrawerOpen: (open) => set({ drawerOpen: open }),

  resetConversation: () => {
    get().abortController?.abort();
    set({
      conversationId: null,
      messages: [],
      isStreaming: false,
      error: null,
      abortController: null,
    });
  },

  stopStreaming: () => {
    get().abortController?.abort();
    set({ isStreaming: false, abortController: null });
  },

  sendMessage: async (message) => {
    const trimmed = message.trim();
    if (!trimmed || get().isStreaming) {
      return;
    }

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    const assistantId = `assistant-${Date.now()}`;
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      toolTraces: [],
    };

    const controller = new AbortController();
    set((state) => ({
      messages: [...state.messages, userMsg, assistantMsg],
      isStreaming: true,
      error: null,
      abortController: controller,
    }));

    const updateAssistant = (updater: (msg: ChatMessage) => ChatMessage) => {
      set((state) => ({
        messages: state.messages.map((m) => (m.id === assistantId ? updater(m) : m)),
      }));
    };

    try {
      await streamSse({
        path: '/chat',
        method: 'POST',
        body: {
          message: trimmed,
          ...(get().conversationId ? { conversationId: get().conversationId } : {}),
        },
        signal: controller.signal,
        onEvent: ({ event, data }) => {
          const payload = (typeof data === 'object' && data !== null ? data : {}) as Record<
            string,
            unknown
          >;

          if (event === 'token' && typeof payload['text'] === 'string') {
            updateAssistant((m) => ({ ...m, content: m.content + payload['text'] }));
          } else if (event === 'tool_start') {
            const trace: ToolTraceItem = {
              id: `trace-${Date.now()}-${Math.random()}`,
              name: String(payload['name'] ?? 'tool'),
              args: (payload['args'] as Record<string, unknown>) ?? {},
            };
            updateAssistant((m) => ({ ...m, toolTraces: [...(m.toolTraces ?? []), trace] }));
          } else if (event === 'tool_end') {
            const toolName = String(payload['name'] ?? 'tool');
            updateAssistant((m) => {
              const traces = [...(m.toolTraces ?? [])];
              const matchIdx = [...traces]
                .reverse()
                .findIndex((t) => t.name === toolName && t.latencyMs === undefined);
              const targetIdx = matchIdx >= 0 ? traces.length - 1 - matchIdx : -1;
              if (targetIdx >= 0 && traces[targetIdx]) {
                traces[targetIdx] = {
                  ...traces[targetIdx],
                  latencyMs: Number(payload['latencyMs'] ?? 0),
                  sanitizedFlag: Boolean(payload['sanitizedFlag']),
                  blocked: Boolean(payload['blocked']),
                  isError: Boolean(payload['isError']),
                  ...(typeof payload['errorCode'] === 'string'
                    ? { errorCode: payload['errorCode'] }
                    : {}),
                  ...(typeof payload['reason'] === 'string' ? { reason: payload['reason'] } : {}),
                };
              }
              return { ...m, toolTraces: traces };
            });
          } else if (event === 'preview_ready') {
            updateAssistant((m) => ({ ...m, preview: data as PreviewArtifact }));
          } else if (event === 'payment_ready') {
            updateAssistant((m) => ({ ...m, paymentReady: data as PaymentReadyArtifact }));
          } else if (event === 'done') {
            if (typeof payload['conversationId'] === 'string') {
              set({ conversationId: payload['conversationId'] });
            }
            if (typeof payload['reply'] === 'string') {
              updateAssistant((m) => ({
                ...m,
                content: m.content || (payload['reply'] as string),
              }));
            }
          } else if (event === 'error') {
            set({ error: String(payload['message'] ?? 'Agent error') });
          }
        },
      });
    } catch (err) {
      if (!controller.signal.aborted) {
        set({ error: err instanceof Error ? err.message : 'Chat stream failed' });
      }
    } finally {
      set({ isStreaming: false, abortController: null });
    }
  },
}));
