import { useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import { RotateCcw, Send, Sparkles, Square } from 'lucide-react';
import { useChatStore } from '../../store/chat.store';
import { BookingPreviewCard } from './BookingPreviewCard';
import { PaymentReadyCard } from './PaymentReadyCard';
import { ToolTraceCard } from './ToolTraceCard';

const STARTER_CHIPS = [
  'Kal Delhi se Kanpur ek lower berth chahiye',
  'Search trains from NDLS to Howrah tomorrow',
  'List my recent bookings',
  'Find trains from Bengaluru to Chennai',
];

export function ChatPanel({ compact = false }: { compact?: boolean }) {
  const { messages, isStreaming, error, sendMessage, stopStreaming, resetConversation } =
    useChatStore();
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  const submit = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setInput('');
    await sendMessage(trimmed);
  };

  return (
    <div className={`flex flex-col ${compact ? 'h-full' : 'h-[calc(100vh-12rem)] min-h-[500px]'}`}>
      <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3 bg-white rounded-t-xl">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-accent-600" />
          <div>
            <div className="text-sm font-bold text-primary-900">Rail Genie Assistant</div>
            <div className="text-[11px] text-gray-500">
              English & Hinglish · Tool-grounded via MCP v2
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={resetConversation}
          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs text-gray-600 hover:bg-gray-100"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          New
        </button>
      </div>

      <div className="flex-1 overflow-y-auto bg-gray-50 p-4 space-y-4">
        {messages.length === 0 && (
          <div className="py-8 text-center space-y-4">
            <p className="text-sm text-gray-600">
              Ask in English or Hinglish — I&apos;ll search trains, check live segment seats, and
              show an itemized preview before booking.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {STARTER_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => void submit(chip)}
                  className="rounded-full border border-primary-200 bg-white px-3 py-1.5 text-xs font-medium text-primary-900 hover:bg-primary-50"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col gap-2 ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            {msg.role === 'assistant' && msg.toolTraces && msg.toolTraces.length > 0 && (
              <div className="w-full max-w-2xl space-y-1.5">
                {msg.toolTraces.map((trace) => (
                  <ToolTraceCard key={trace.id} trace={trace} />
                ))}
              </div>
            )}

            {(msg.content || (msg.role === 'assistant' && isStreaming)) && (
              <div
                className={`max-w-2xl rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                  msg.role === 'user'
                    ? 'bg-primary-900 text-white'
                    : 'bg-white text-gray-800 border border-gray-200 prose prose-sm max-w-none'
                }`}
              >
                {msg.role === 'user' ? (
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                ) : (
                  <Markdown>{msg.content || 'Thinking…'}</Markdown>
                )}
              </div>
            )}

            {msg.preview && (
              <div className="w-full max-w-2xl">
                <BookingPreviewCard
                  preview={msg.preview}
                  disabled={isStreaming}
                  onConfirm={() => void submit('Yes, confirm and hold seats')}
                />
              </div>
            )}

            {msg.paymentReady && (
              <div className="w-full max-w-2xl">
                <PaymentReadyCard payment={msg.paymentReady} />
              </div>
            )}
          </div>
        ))}

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(input);
        }}
        className="flex items-center gap-2 border-t border-gray-200 bg-white p-3 rounded-b-xl"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask in English or Hinglish…"
          className="input-field flex-1"
          disabled={isStreaming}
        />
        {isStreaming ? (
          <button type="button" onClick={stopStreaming} className="btn-danger px-3">
            <Square className="h-4 w-4" />
          </button>
        ) : (
          <button type="submit" disabled={!input.trim()} className="btn-primary px-4">
            <Send className="h-4 w-4" />
          </button>
        )}
      </form>
    </div>
  );
}
