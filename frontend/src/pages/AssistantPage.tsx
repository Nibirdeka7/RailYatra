import { useState } from 'react';
import { MessageSquare, PanelLeftClose, PanelLeftOpen, Plus, Trash2 } from 'lucide-react';
import { AssistantPanel } from '../components/assistant/AssistantPanel';
import { useAssistantStore } from '../store/assistant.store';
import { cn } from '../utils/cn';

export function AssistantPage() {
  const threads = useAssistantStore((s) => s.threads);
  const conversationId = useAssistantStore((s) => s.conversationId);
  const selectConversation = useAssistantStore((s) => s.selectConversation);
  const newConversation = useAssistantStore((s) => s.newConversation);
  const removeThread = useAssistantStore((s) => s.removeThreadFromList);

  const [railOpen, setRailOpen] = useState(true);

  return (
    <div className="flex h-[calc(100vh-60px)] w-full overflow-hidden bg-white">
      {/* Compact thread rail (240px desktop, collapsible on mobile) */}
      <aside
        className={cn(
          'shrink-0 border-r border-[#E3E7ED] bg-[#F6F7F9] transition-all duration-150',
          railOpen ? 'w-[240px]' : 'w-0 overflow-hidden border-r-0',
          'hidden md:flex md:flex-col',
        )}
      >
        <div className="flex h-[60px] items-center justify-between border-b border-[#E3E7ED] px-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
            Threads
          </span>
          <button
            type="button"
            onClick={newConversation}
            aria-label="Start new thread"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#475467] hover:bg-[#EBEEF2] hover:text-[#0B1220] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {threads.length === 0 ? (
            <p className="px-2 py-6 text-center text-xs text-[#667085]">No saved threads</p>
          ) : (
            threads.map((thread) => {
              const active = thread.id === conversationId;
              return (
                <div
                  key={thread.id}
                  className={cn(
                    'group flex items-center gap-1 rounded-lg px-2 py-1.5 transition-colors',
                    active ? 'bg-white shadow-[0_1px_2px_rgba(11,18,32,0.06)]' : 'hover:bg-[#EBEEF2]',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => void selectConversation(thread.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                  >
                    <MessageSquare
                      className={cn(
                        'h-3.5 w-3.5 shrink-0',
                        active ? 'text-[#0B1220]' : 'text-[#667085]',
                      )}
                      strokeWidth={1.75}
                    />
                    <span
                      className={cn(
                        'truncate text-xs',
                        active ? 'font-medium text-[#0B1220]' : 'text-[#475467]',
                      )}
                    >
                      {thread.title}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeThread(thread.id)}
                    aria-label={`Remove thread ${thread.title}`}
                    className="hidden rounded p-1 text-[#667085] hover:text-[#B91C1C] group-hover:flex cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main conversation canvas */}
      <div className="relative flex min-w-0 flex-1 flex-col">
        <button
          type="button"
          onClick={() => setRailOpen((v) => !v)}
          aria-label={railOpen ? 'Collapse thread rail' : 'Expand thread rail'}
          className="hidden md:flex absolute left-3 top-[68px] z-10 h-7 w-7 items-center justify-center rounded-lg border border-[#E3E7ED] bg-white text-[#667085] shadow-sm hover:text-[#0B1220] cursor-pointer"
        >
          {railOpen ? (
            <PanelLeftClose className="h-3.5 w-3.5" strokeWidth={1.75} />
          ) : (
            <PanelLeftOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
          )}
        </button>
        <AssistantPanel mode="page" />
      </div>
    </div>
  );
}
