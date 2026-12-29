import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  widthClassName?: string;
  hideHeader?: boolean;
  children: ReactNode;
}

export function Drawer({
  open,
  onClose,
  title,
  widthClassName = 'max-w-[440px]',
  hideHeader = false,
  children,
}: DrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0B1220]/30 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title ?? 'Drawer'}
    >
      <div
        className={cn(
          'flex h-full w-full flex-col border-l border-[#E3E7ED] bg-white shadow-2xl animate-drawer-in',
          widthClassName,
        )}
      >
        {!hideHeader && (
          <div className="flex h-[60px] shrink-0 items-center justify-between border-b border-[#E3E7ED] px-5">
            <h2 className="text-sm font-semibold text-[#0B1220]">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="rounded-lg p-1.5 text-[#667085] hover:bg-[#F1F3F6] hover:text-[#0B1220] transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        )}
        <div className="flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
