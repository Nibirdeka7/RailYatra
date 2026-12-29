import { ChatPanel } from '../components/assistant/ChatPanel';

export function AssistantPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <div className="overflow-hidden rounded-xl border border-gray-200 shadow-sm">
        <ChatPanel />
      </div>
    </div>
  );
}
