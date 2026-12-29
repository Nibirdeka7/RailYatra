import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useToastStore, type ToastTone } from '../../store/toast.store';
import { cn } from '../../utils/cn';

const TONE_ICON: Record<ToastTone, typeof Info> = {
  info: Info,
  success: CheckCircle2,
  warn: AlertTriangle,
  error: AlertCircle,
};

const TONE_ACCENT: Record<ToastTone, string> = {
  info: 'text-[#1D4ED8]',
  success: 'text-[#047857]',
  warn: 'text-[#B45309]',
  error: 'text-[#B91C1C]',
};

export function ToastViewport() {
  const items = useToastStore((s) => s.items);
  const dismiss = useToastStore((s) => s.dismiss);

  if (items.length === 0) return null;

  return (
    <div
      className="no-print pointer-events-none fixed bottom-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      aria-live="polite"
    >
      {items.map((item) => {
        const Icon = TONE_ICON[item.tone];
        return (
          <div
            key={item.id}
            className="pointer-events-auto floating-surface animate-fade-in flex items-start gap-3 rounded-xl px-4 py-3"
          >
            <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', TONE_ACCENT[item.tone])} strokeWidth={1.75} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#0B1220]">{item.title}</p>
              {item.description && (
                <p className="mt-0.5 text-xs text-[#475467]">{item.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 text-[#667085] hover:bg-[#F1F3F6] hover:text-[#0B1220] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
