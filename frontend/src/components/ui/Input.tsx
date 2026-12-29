import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../utils/cn';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, leftIcon, rightSlot, id, className, ...rest },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;

  return (
    <div className="w-full space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-xs font-medium text-[#475467]"
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {leftIcon && (
          <span className="pointer-events-none absolute left-3 text-[#667085]">{leftIcon}</span>
        )}
        <input
          ref={ref}
          id={inputId}
          className={cn(
            'h-10 w-full rounded-lg border bg-white px-3 text-sm text-[#0B1220] placeholder:text-[#667085] transition-colors duration-150',
            'border-[#E3E7ED] hover:border-[#CBD2DC] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#EFF6FF]',
            'disabled:bg-[#F1F3F6] disabled:text-[#667085] disabled:cursor-not-allowed',
            error && 'border-[#B91C1C] focus:border-[#B91C1C] focus:ring-[#FEF2F2]',
            leftIcon ? 'pl-9' : '',
            rightSlot ? 'pr-9' : '',
            className,
          )}
          {...rest}
        />
        {rightSlot && <span className="absolute right-2.5 flex items-center">{rightSlot}</span>}
      </div>
      {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
      {!error && hint && <p className="text-xs text-[#667085]">{hint}</p>}
    </div>
  );
});
