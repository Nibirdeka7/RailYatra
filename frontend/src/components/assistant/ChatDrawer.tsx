import { X } from 'lucide-react';
import { useChatStore } from '../../store/chat.store';
import { ChatPanel } from './ChatPanel';

export function ChatDrawer() {
  const { drawerOpen, setDrawerOpen } = useChatStore();

  if (!drawerOpen) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-[1px]">
      <div className="relative flex h-full w-full max-w-lg flex-col bg-white shadow-2xl animate-slide-in">
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="absolute right-3 top-3 z-10 rounded-lg p-1.5 text-gray-500 hover:bg-gray-100"
          aria-label="Close chat drawer"
        >
          <X className="h-5 w-5" />
        </button>
        <ChatPanel compact />
      </div>
    </div>
  );
}
