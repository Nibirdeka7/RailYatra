import { Clock } from 'lucide-react';
import type { SeatItem } from '../../types/api';
import { cn } from '../../utils/cn';
import { formatCurrency, formatSeatCode, formatSeatNumber } from '../../utils/format';

interface BerthTileProps {
  seat: SeatItem;
  selected: boolean;
  onToggle: (seat: SeatItem) => void;
}

export function BerthTile({ seat, selected, onToggle }: BerthTileProps) {
  const effectiveAvailable = seat.segmentStatus
    ? seat.segmentStatus === 'AVAILABLE'
    : seat.status === 'AVAILABLE';

  const isLocked = !effectiveAvailable && seat.status === 'LOCKED';
  const isDisabled = !effectiveAvailable && !selected;

  return (
    <button
      type="button"
      disabled={isDisabled}
      onClick={() => onToggle(seat)}
      aria-pressed={selected}
      aria-label={`Seat ${seat.seatNumber} ${formatSeatCode(seat.seatType)}, ${formatCurrency(seat.price)}, ${
        selected ? 'selected' : effectiveAvailable ? 'available' : isLocked ? 'locked' : 'booked'
      }`}
      className={cn(
        'group relative flex h-[62px] w-full flex-col items-center justify-center rounded-lg border px-2 text-center transition-all duration-150',
        selected
          ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white shadow-sm ring-2 ring-[#BFDBFE] cursor-pointer'
          : effectiveAvailable
            ? 'border-[#E3E7ED] bg-white text-[#0B1220] hover:border-[#1D4ED8] hover:bg-[#EFF6FF]/40 cursor-pointer'
            : isLocked
              ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] cursor-not-allowed'
              : 'berth-hatched border-[#CBD2DC] cursor-not-allowed',
      )}
    >
      {effectiveAvailable && !selected && (
        <span
          className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#10B981]"
          aria-hidden="true"
        />
      )}
      {isLocked && (
        <Clock
          className="absolute right-1.5 top-1.5 h-3 w-3 text-[#F59E0B]"
          strokeWidth={1.75}
          aria-hidden="true"
        />
      )}

      <span className="font-mono text-sm font-semibold leading-none tabular">
        {formatSeatNumber(seat.seatNumber)}
      </span>
      <span
        className={cn(
          'mt-1 text-[10px] font-medium tracking-wide uppercase leading-none',
          selected
            ? 'text-white/90'
            : effectiveAvailable
              ? 'text-[#475467]'
              : isLocked
                ? 'text-[#B45309]'
                : 'text-[#98A2B3]',
        )}
      >
        {formatSeatCode(seat.seatType)}
      </span>
      <span
        className={cn(
          'mt-1 font-mono text-[9px] tabular leading-none opacity-80 transition-opacity',
          selected ? 'text-white/80' : effectiveAvailable ? 'text-[#667085] group-hover:opacity-100' : 'opacity-60',
        )}
      >
        {formatCurrency(seat.price)}
      </span>
    </button>
  );
}
