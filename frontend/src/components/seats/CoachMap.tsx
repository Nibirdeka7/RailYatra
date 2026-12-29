import type { SeatItem } from '../../types/api';
import { BerthTile } from './BerthTile';

interface CoachBay {
  index: number;
  leftMain: SeatItem[];
  rightMain: SeatItem[];
  sideBerths: SeatItem[];
}

function buildCoachBays(seats: SeatItem[]): CoachBay[] {
  const sorted = [...seats].sort((a, b) => a.seatNumber - b.seatNumber);
  const hasMiddle = sorted.some((s) => s.seatType === 'MIDDLE');
  const baySize = hasMiddle ? 8 : 6;

  const bays: CoachBay[] = [];
  for (let i = 0; i < sorted.length; i += baySize) {
    const chunk = sorted.slice(i, i + baySize);
    const main = chunk.filter(
      (s) => s.seatType === 'LOWER' || s.seatType === 'MIDDLE' || s.seatType === 'UPPER',
    );
    const side = chunk.filter((s) => s.seatType === 'SIDE_LOWER' || s.seatType === 'SIDE_UPPER');

    // Split main berths into facing upper/lower rows inside each compartment bay
    const mid = Math.ceil(main.length / 2);
    const leftMain = main.slice(0, mid);
    const rightMain = main.slice(mid);

    bays.push({
      index: Math.floor(i / baySize) + 1,
      leftMain,
      rightMain,
      sideBerths: side,
    });
  }
  return bays;
}

interface CoachMapProps {
  seats: SeatItem[];
  selectedIds: Set<string>;
  onToggleSeat: (seat: SeatItem) => void;
}

export function CoachMap({ seats, selectedIds, onToggleSeat }: CoachMapProps) {
  const bays = buildCoachBays(seats);

  return (
    <div className="surface-card overflow-x-auto p-4 sm:p-6">
      <div className="min-w-[500px] space-y-4">
        {/* Coach orientation header */}
        <div className="grid grid-cols-[1fr_52px_108px] items-center gap-3 px-2 text-[10px] font-semibold uppercase tracking-widest text-[#667085]">
          <div className="flex items-center justify-between">
            <span>Main berths</span>
            <span>LB · MB · UB</span>
          </div>
          <span className="text-center">Aisle</span>
          <span className="text-center">Side</span>
        </div>

        {/* Compartment bays */}
        <div className="space-y-3">
          {bays.map((bay) => (
            <div
              key={bay.index}
              className="grid grid-cols-[1fr_52px_108px] items-stretch gap-3 rounded-xl border border-[#E3E7ED] bg-[#F6F7F9]/60 p-3"
            >
              {/* Main compartment (facing rows) */}
              <div className="flex flex-col justify-between gap-2">
                <div className="grid grid-cols-3 gap-2">
                  {bay.leftMain.map((seat) => (
                    <BerthTile
                      key={seat.seatId}
                      seat={seat}
                      selected={selectedIds.has(seat.seatId)}
                      onToggle={onToggleSeat}
                    />
                  ))}
                </div>
                {bay.rightMain.length > 0 && (
                  <div className="grid grid-cols-3 gap-2">
                    {bay.rightMain.map((seat) => (
                      <BerthTile
                        key={seat.seatId}
                        seat={seat}
                        selected={selectedIds.has(seat.seatId)}
                        onToggle={onToggleSeat}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Aisle corridor */}
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#CBD2DC] bg-white/50 px-1 py-2">
                <span className="font-mono text-[10px] font-medium text-[#667085] tabular">
                  B{bay.index}
                </span>
                <span className="mt-1 text-[9px] font-medium uppercase tracking-widest text-[#98A2B3] [writing-mode:vertical-rl]">
                  Aisle
                </span>
              </div>

              {/* Side berths */}
              <div className="flex flex-col justify-between gap-2">
                {bay.sideBerths.map((seat) => (
                  <BerthTile
                    key={seat.seatId}
                    seat={seat}
                    selected={selectedIds.has(seat.seatId)}
                    onToggle={onToggleSeat}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Minimal legend */}
        <div className="flex flex-wrap items-center gap-5 border-t border-[#E3E7ED] pt-4 text-xs text-[#475467]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded border border-[#E3E7ED] bg-white">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            </span>
            Available
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded border border-[#1D4ED8] bg-[#1D4ED8]" />
            Selected
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded border border-[#FDE68A] bg-[#FFFBEB]" />
            Locked
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="berth-hatched h-3.5 w-3.5 rounded border border-[#CBD2DC]" />
            Booked / Unavailable
          </span>
        </div>
      </div>
    </div>
  );
}
