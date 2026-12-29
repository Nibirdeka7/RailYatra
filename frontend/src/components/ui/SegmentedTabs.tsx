import { cn } from '../../utils/cn';

export interface SegmentedTabOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

interface SegmentedTabsProps<T extends string> {
  options: Array<SegmentedTabOption<T>>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
  fullWidth?: boolean;
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  className,
  fullWidth = false,
}: SegmentedTabsProps<T>) {
  return (
    <div
      role="tablist"
      className={cn(
        'inline-flex items-center gap-0.5 rounded-lg border border-[#E3E7ED] bg-[#F1F3F6] p-0.5 overflow-x-auto',
        fullWidth && 'flex w-full',
        className,
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-all duration-150 cursor-pointer',
              fullWidth && 'flex-1',
              active
                ? 'bg-white text-[#0B1220] shadow-[0_1px_2px_rgba(11,18,32,0.06)]'
                : 'text-[#475467] hover:text-[#0B1220]',
            )}
          >
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <span
                className={cn(
                  'rounded-full px-1.5 py-px font-mono text-[10px] tabular',
                  active ? 'bg-[#F1F3F6] text-[#0B1220]' : 'text-[#667085]',
                )}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
