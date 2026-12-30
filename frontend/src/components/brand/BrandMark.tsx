import { cn } from '../../utils/cn';

interface BrandMarkProps {
  className?: string;
  inverted?: boolean;
}

export function BrandMark({ className, inverted = false }: BrandMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <rect width="24" height="24" rx="5" fill={inverted ? '#FFFFFF' : '#0B1220'} />
      <path
        d="M6.5 18.5L10.2 5.5"
        stroke={inverted ? '#0B1220' : '#FFFFFF'}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M17.5 18.5L13.8 5.5"
        stroke={inverted ? '#0B1220' : '#FFFFFF'}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M8.5 15.2H15.5"
        stroke="#1D4ED8"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M9.6 11.4H14.4"
        stroke="#1D4ED8"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M10.7 7.8H13.3"
        stroke={inverted ? '#475467' : '#FFFFFF'}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity="0.65"
      />
    </svg>
  );
}
