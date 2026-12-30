import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowUp,
  Maximize2,
  MessageSquare,
  Plus,
  Square,
  X,
} from 'lucide-react';
import { useAssistantStore } from '../../store/assistant.store';
import { useUiStore } from '../../store/ui.store';
import { cn } from '../../utils/cn';
import { BookingPreviewCard } from './BookingPreviewCard';
import { PaymentReadyCard } from './PaymentReadyCard';
import { ToolTraceList } from './ToolTraceList';
import { UsageCaption } from './UsageCaption';

const STARTER_CHIPS = [
  'Delhi to Kanpur tomorrow, lower berth',
  'Kal Guwahati se Kolkata koi train hai?',
  'Show my upcoming bookings',
];

function stripThinkingTags(text: string): string {
  return text
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
    .replace(/<thinking>[\s\S]*$/i, '')
    .trim();
}

interface AssistantPanelProps {
  mode?: 'drawer' | 'page';
}

export function AssistantPanel({ mode = 'page' }: AssistantPanelProps) {
  const navigate = useNavigate();
  const closeAssistantDrawer = useUiStore((s) => s.closeAssistantDrawer);

  const messages = useAssistantStore((s) => s.messages);
  const isStreaming = useAssistantStore((s) => s.isStreaming);
  const isLoadingHistory = useAssistantStore((s) => s.isLoadingHistory);
  const error = useAssistantStore((s) => s.error);
  const sendMessage = useAssistantStore((s) => s.sendMessage);
  const stopStreaming = useAssistantStore((s) => s.stopStreaming);
  const newConversation = useAssistantStore((s) => s.newConversation);

  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [messages, isStreaming]);

  const submit = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isStreaming) return;
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    await sendMessage(trimmed);
  };

  const latestPreviewIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i]?.preview) return i;
    }
    return -1;
  })();

  const hasPaymentAfter = (idx: number) =>
    messages.slice(idx).some((m) => Boolean(m.paymentReady));

  return (
    <div className="flex h-full flex-col bg-white">
      {/* Clean header */}
      <header className="flex h-[60px] shrink-0 items-center justify-between gap-2 border-b border-[#E3E7ED] px-4">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E3E7ED] bg-[#F1F3F6] text-[#475467]">
            <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.75} />
          </span>
          <span className="font-display text-sm font-semibold text-[#0B1220]">
            Booking Assistant
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={newConversation}
            aria-label="New chat"
            className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#475467] hover:bg-[#F1F3F6] hover:text-[#0B1220] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="hidden sm:inline">New chat</span>
          </button>

          {isStreaming && (
            <button
              type="button"
              onClick={stopStreaming}
              aria-label="Stop generating"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E3E7ED] px-2.5 text-xs font-medium text-[#0B1220] hover:bg-[#F1F3F6] cursor-pointer"
            >
              <Square className="h-3 w-3 fill-current" strokeWidth={1.75} />
              Stop
            </button>
          )}

          {mode === 'drawer' && (
            <>
              <button
                type="button"
                onClick={() => {
                  closeAssistantDrawer();
                  navigate('/assistant');
                }}
                aria-label="Expand assistant workspace"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#475467] hover:bg-[#F1F3F6] hover:text-[#0B1220] cursor-pointer"
              >
                <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={closeAssistantDrawer}
                aria-label="Close assistant drawer"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#475467] hover:bg-[#F1F3F6] hover:text-[#0B1220] cursor-pointer"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </>
          )}
        </div>
      </header>

      {/* Scrollable messages */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 py-5 bg-[#F6F7F9]/50"
      >
        <div className={cn('mx-auto space-y-5', mode === 'page' ? 'max-w-3xl' : '')}>
          {isLoadingHistory ? (
            <p className="py-12 text-center text-xs text-[#667085]">Loading conversation…</p>
          ) : messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl border border-[#E3E7ED] bg-[#F1F3F6] text-[#475467]">
                <MessageSquare className="h-5 w-5" strokeWidth={1.75} />
              </div>
              <h2 className="font-display text-lg font-semibold text-[#0B1220]">
                Ask in English or Hinglish
              </h2>
              <div className="mt-5 flex max-w-md flex-col gap-2 w-full">
                {STARTER_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => void submit(chip)}
                    className="rounded-xl border border-[#E3E7ED] bg-white px-4 py-2.5 text-left text-xs font-medium text-[#0B1220] transition-colors hover:border-[#CBD2DC] hover:bg-[#F1F3F6] cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => {
              const isActivePlaceholder =
                msg.role === 'assistant' && isStreaming && idx === messages.length - 1;
              const visibleContent =
                msg.role === 'assistant' ? stripThinkingTags(msg.content) : msg.content;

              return (
                <div
                  key={msg.id}
                  className={cn(
                    'flex flex-col gap-2',
                    msg.role === 'user' ? 'items-end' : 'items-start',
                  )}
                >
                  {msg.role === 'assistant' && msg.toolTraces && msg.toolTraces.length > 0 && (
                    <ToolTraceList traces={msg.toolTraces} />
                  )}

                  {(visibleContent || isActivePlaceholder) && (
                    <div
                      className={cn(
                        'max-w-[90%] text-sm',
                        msg.role === 'user'
                          ? 'rounded-2xl rounded-br-md bg-[#0B1220] px-4 py-2.5 text-white'
                          : 'w-full max-w-none rounded-2xl border border-[#E3E7ED] bg-white px-4 py-3',
                      )}
                    >
                      {msg.role === 'user' ? (
                        <p className="whitespace-pre-wrap">{visibleContent}</p>
                      ) : visibleContent ? (
                        <div className="md-prose">
                          <Markdown remarkPlugins={[remarkGfm]}>{visibleContent}</Markdown>
                        </div>
                      ) : (
                        <span className="text-xs text-[#667085]">Thinking…</span>
                      )}
                    </div>
                  )}

                  {msg.preview && (
                    <div className="w-full">
                      <BookingPreviewCard
                        preview={msg.preview}
                        disabled={isStreaming || idx < latestPreviewIdx || hasPaymentAfter(idx)}
                        onConfirm={() => void submit('Yes, confirm and hold seats')}
                        onChangeDetails={() => {
                          textareaRef.current?.focus();
                          setInput('Change the passenger or berth details: ');
                        }}
                      />
                    </div>
                  )}

                  {msg.paymentReady && (
                    <div className="w-full">
                      <PaymentReadyCard
                        payment={msg.paymentReady}
                        statusOverride={msg.bookingStatusOverride}
                      />
                    </div>
                  )}

                  {msg.role === 'assistant' && (msg.usage || msg.latencyMs) && (
                    <UsageCaption usage={msg.usage} latencyMs={msg.latencyMs} />
                  )}
                </div>
              );
            })
          )}

          {error && (
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs text-[#B91C1C]">
              {error}
            </div>
          )}
        </div>
      </div>

      {/* Elevated composer */}
      <div className="shrink-0 border-t border-[#E3E7ED] bg-white p-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(input);
          }}
          className={cn(
            'mx-auto flex items-end gap-2 rounded-xl border border-[#E3E7ED] bg-white px-3 py-2 transition-colors focus-within:border-[#1D4ED8] focus-within:ring-2 focus-within:ring-[#EFF6FF]',
            mode === 'page' ? 'max-w-3xl' : '',
          )}
        >
          <textarea
            ref={textareaRef}
            id={mode === 'drawer' ? 'assistant-input-drawer' : 'assistant-input-page'}
            name="message"
            rows={1}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void submit(input);
              }
            }}
            placeholder="Message booking assistant…"
            aria-label="Message booking assistant"
            disabled={isStreaming}
            className="max-h-[120px] flex-1 resize-none bg-transparent py-1 text-sm text-[#0B1220] placeholder:text-[#667085] focus:outline-none disabled:opacity-60"
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={stopStreaming}
              aria-label="Stop generating"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0B1220] text-white hover:bg-[#1E293B] cursor-pointer"
            >
              <Square className="h-3 w-3 fill-current" strokeWidth={1.75} />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="Send message"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0B1220] text-white transition-colors hover:bg-[#1E293B] disabled:bg-[#E3E7ED] disabled:text-[#98A2B3] disabled:cursor-not-allowed cursor-pointer"
            >
              <ArrowUp className="h-4 w-4" strokeWidth={2} />
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
