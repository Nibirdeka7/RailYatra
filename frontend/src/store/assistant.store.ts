import { create } from 'zustand';
import { chatApi } from '../api/chat.api';
import type {
  LiveBookingUpdateEvent,
  PaymentReadyArtifact,
  PreviewArtifact,
  ToolTraceItem,
  UsageArtifact,
} from '../types/api';

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolTraces?: ToolTraceItem[];
  preview?: PreviewArtifact;
  paymentReady?: PaymentReadyArtifact;
  bookingStatusOverride?: string;
  usage?: UsageArtifact;
  latencyMs?: number;
}

export interface ThreadSummary {
  id: string;
  title: string;
  updatedAt: string;
}

const THREADS_KEY = 'rg:assistant_threads_v1';

function readStoredThreads(): ThreadSummary[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(THREADS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ThreadSummary[]).slice(0, 25) : [];
  } catch {
    return [];
  }
}

function writeStoredThreads(threads: ThreadSummary[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THREADS_KEY, JSON.stringify(threads.slice(0, 25)));
  } catch {
    // ignore storage quota errors
  }
}

function clearStoredThreads(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(THREADS_KEY);
  } catch {
    // ignore
  }
}

interface AssistantState {
  conversationId: string | null;
  threads: ThreadSummary[];
  messages: AssistantMessage[];
  isStreaming: boolean;
  isLoadingHistory: boolean;
  error: string | null;
  abortController: AbortController | null;
  newConversation: () => void;
  clearAllForLogout: () => void;
  selectConversation: (conversationId: string) => Promise<void>;
  removeThreadFromList: (conversationId: string) => void;
  sendMessage: (message: string) => Promise<void>;
  stopStreaming: () => void;
  updateBookingStatus: (bookingId: string, status: string) => void;
}

export const useAssistantStore = create<AssistantState>((set, get) => ({
  conversationId: null,
  threads: readStoredThreads(),
  messages: [],
  isStreaming: false,
  isLoadingHistory: false,
  error: null,
  abortController: null,

  newConversation: () => {
    get().abortController?.abort();
    set({
      conversationId: null,
      messages: [],
      isStreaming: false,
      isLoadingHistory: false,
      error: null,
      abortController: null,
    });
  },

  clearAllForLogout: () => {
    get().abortController?.abort();
    clearStoredThreads();
    set({
      conversationId: null,
      threads: [],
      messages: [],
      isStreaming: false,
      isLoadingHistory: false,
      error: null,
      abortController: null,
    });
  },

  removeThreadFromList: (conversationId) => {
    const next = get().threads.filter((t) => t.id !== conversationId);
    writeStoredThreads(next);
    set((state) => ({
      threads: next,
      ...(state.conversationId === conversationId
        ? { conversationId: null, messages: [], error: null }
        : {}),
    }));
  },

  selectConversation: async (conversationId) => {
    get().abortController?.abort();
    set({
      conversationId,
      isLoadingHistory: true,
      isStreaming: false,
      error: null,
      abortController: null,
    });
    try {
      const history = await chatApi.getHistory(conversationId);
      const mapped: AssistantMessage[] = history.messages.map((m, idx) => ({
        id: `hist-${conversationId}-${idx}`,
        role: m.role,
        content: m.content,
      }));
      set({ messages: mapped, isLoadingHistory: false });
    } catch (err) {
      set({
        isLoadingHistory: false,
        error: err instanceof Error ? err.message : 'Unable to load conversation',
      });
    }
  },

  stopStreaming: () => {
    get().abortController?.abort();
    set({ isStreaming: false, abortController: null });
  },

  updateBookingStatus: (bookingId, status) => {
    set((state) => ({
      messages: state.messages.map((m) =>
        m.paymentReady?.bookingId === bookingId ? { ...m, bookingStatusOverride: status } : m,
      ),
    }));
  },

  sendMessage: async (message) => {
    const trimmed = message.trim();
    if (!trimmed || get().isStreaming) {
      return;
    }

    const userMsg: AssistantMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    const assistantId = `assistant-${Date.now()}`;
    const assistantMsg: AssistantMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      toolTraces: [],
    };

    const controller = new AbortController();
    const startedAt = performance.now();

    set((state) => ({
      messages: [...state.messages, userMsg, assistantMsg],
      isStreaming: true,
      error: null,
      abortController: controller,
    }));

    const updateAssistant = (updater: (msg: AssistantMessage) => AssistantMessage) => {
      set((state) => ({
        messages: state.messages.map((m) => (m.id === assistantId ? updater(m) : m)),
      }));
    };

    try {
      await chatApi.streamTurn({
        message: trimmed,
        conversationId: get().conversationId,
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
              id: `trace-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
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
          } else if (event === 'booking_updated') {
            const update = data as LiveBookingUpdateEvent;
            if (update.bookingId && update.status) {
              get().updateBookingStatus(update.bookingId, String(update.status));
            }
          } else if (event === 'usage') {
            updateAssistant((m) => ({ ...m, usage: data as UsageArtifact }));
          } else if (event === 'done') {
            const resolvedConvId =
              typeof payload['conversationId'] === 'string'
                ? payload['conversationId']
                : get().conversationId;
            if (resolvedConvId) {
              const existing = get().threads.filter((t) => t.id !== resolvedConvId);
              const prior = get().threads.find((t) => t.id === resolvedConvId);
              const title =
                prior?.title ??
                (trimmed.length > 42 ? `${trimmed.slice(0, 42).trim()}…` : trimmed);
              const updatedThreads: ThreadSummary[] = [
                { id: resolvedConvId, title, updatedAt: new Date().toISOString() },
                ...existing,
              ].slice(0, 25);
              writeStoredThreads(updatedThreads);
              set({ conversationId: resolvedConvId, threads: updatedThreads });
            }
            const totalMs = Math.round(performance.now() - startedAt);
            updateAssistant((m) => ({
              ...m,
              latencyMs: totalMs,
              content:
                m.content || (typeof payload['reply'] === 'string' ? payload['reply'] : ''),
            }));
          } else if (event === 'error') {
            set({ error: String(payload['message'] ?? 'Assistant encountered an error') });
          }
        },
      });
    } catch (err) {
      if (!controller.signal.aborted) {
        set({ error: err instanceof Error ? err.message : 'Unable to reach assistant' });
      }
    } finally {
      set({ isStreaming: false, abortController: null });
    }
  },
}));
