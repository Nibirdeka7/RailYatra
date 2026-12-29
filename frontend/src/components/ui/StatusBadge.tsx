import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

export type StatusTone = 'open' | 'warn' | 'danger' | 'neutral' | 'cobalt' | 'genie';

interface StatusBadgeProps {
  tone?: StatusTone;
  dot?: boolean;
  children: ReactNode;
  className?: string;
}

const TONE_MAP: Record<StatusTone, { pill: string; dot: string }> = {
  open: { pill: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]', dot: 'bg-[#10B981]' },
  warn: { pill: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]', dot: 'bg-[#F59E0B]' },
  danger: { pill: 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]', dot: 'bg-[#EF4444]' },
  neutral: { pill: 'bg-[#F1F3F6] text-[#475467] border-[#E3E7ED]', dot: 'bg-[#667085]' },
  cobalt: { pill: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]', dot: 'bg-[#1D4ED8]' },
  genie: { pill: 'bg-[#EEF2FF] text-[#4F46E5] border-[#C7D2FE]', dot: 'bg-[#4F46E5]' },
};

export function StatusBadge({
  tone = 'neutral',
  dot = true,
  children,
  className,
}: StatusBadgeProps) {
  const styles = TONE_MAP[tone];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        styles.pill,
        className,
      )}
    >
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', styles.dot)} />}
      {children}
    </span>
  );
}
