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
      <rect
        width="24"
        height="24"
        rx="6"
        fill={inverted ? '#FFFFFF' : '#0B1220'}
      />
      <path
        d="M7.5 18.5L10.4 6.5"
        stroke={inverted ? '#0B1220' : '#FFFFFF'}
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M16.5 18.5L13.6 6.5"
        stroke={inverted ? '#0B1220' : '#FFFFFF'}
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M9.1 14.5H14.9"
        stroke={inverted ? '#0B1220' : '#FFFFFF'}
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeOpacity="0.55"
      />
      <path
        d="M10.1 10.6H13.9"
        stroke={inverted ? '#0B1220' : '#FFFFFF'}
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeOpacity="0.55"
      />
      <path
        d="M9.5 6.8L12 4.4L14.5 6.8"
        stroke={inverted ? '#1D4ED8' : '#60A5FA'}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
