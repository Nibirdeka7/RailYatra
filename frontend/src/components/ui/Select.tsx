import { forwardRef, useId, type SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../utils/cn';

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, error, id, className, children, ...rest },
  ref,
) {
  const generatedId = useId();
  const selectId = id ?? generatedId;

  return (
    <div className="w-full space-y-1.5">
      {label && (
        <label htmlFor={selectId} className="block text-xs font-medium text-[#475467]">
          {label}
        </label>
      )}
      <div className="relative">
        <select
          ref={ref}
          id={selectId}
          className={cn(
            'h-10 w-full appearance-none rounded-lg border bg-white pl-3 pr-9 text-sm text-[#0B1220] transition-colors duration-150',
            'border-[#E3E7ED] hover:border-[#CBD2DC] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#EFF6FF]',
            'disabled:bg-[#F1F3F6] disabled:text-[#667085] disabled:cursor-not-allowed',
            error && 'border-[#B91C1C]',
            className,
          )}
          {...rest}
        >
          {children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#667085]"
          strokeWidth={1.75}
        />
      </div>
      {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
    </div>
  );
});
