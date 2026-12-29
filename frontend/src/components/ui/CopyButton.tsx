import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '../../utils/cn';
import { toast } from '../../store/toast.store';

interface CopyButtonProps {
  value: string;
  label?: string;
  className?: string;
  iconOnly?: boolean;
}

export function CopyButton({ value, label = 'Copy', className, iconOnly = false }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Clipboard unavailable', 'Select and copy the text manually.');
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={copied ? 'Copied' : label}
      className={cn(
        'inline-flex items-center gap-1 rounded-md border border-[#E3E7ED] bg-white text-xs font-medium text-[#475467] transition-colors hover:bg-[#F1F3F6] hover:text-[#0B1220] cursor-pointer',
        iconOnly ? 'h-7 w-7 justify-center' : 'h-7 px-2.5',
        className,
      )}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-[#047857]" strokeWidth={2} />
      ) : (
        <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
      )}
      {!iconOnly && <span>{copied ? 'Copied' : label}</span>}
    </button>
  );
}
