import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, TrainFront, X } from 'lucide-react';
import { inventoryApi } from '../api/inventory.api';
import { CoachMap } from '../components/seats/CoachMap';
import { Button, EmptyState, Skeleton, StatusBadge } from '../components/ui';
import { useBookingStore } from '../store/booking.store';
import { toast } from '../store/toast.store';
import type { SeatItem, SeatType } from '../types/api';
import { MAX_SEATS_PER_BOOKING, SEAT_TYPES } from '../utils/constants';
import { cn } from '../utils/cn';
import {
  formatCurrency,
  formatDate,
  formatSeatCode,
  formatSeatNumber,
  formatSeatType,
} from '../utils/format';

export function SeatSelectionPage() {
  const { scheduleId = '' } = useParams();
  const navigate = useNavigate();

  const selectedTrain = useBookingStore((s) => s.selectedTrain);
  const fromStation = useBookingStore((s) => s.fromStation);
  const toStation = useBookingStore((s) => s.toStation);
  const selectedSeats = useBookingStore((s) => s.selectedSeats);
  const toggleSeat = useBookingStore((s) => s.toggleSeat);
  const removeSeat = useBookingStore((s) => s.removeSeat);

  const [berthFilter, setBerthFilter] = useState<SeatType | ''>('');

  const hasSegment = Boolean(scheduleId && fromStation && toStation);

  const seatsQuery = useQuery({
    queryKey: ['seats', scheduleId, fromStation?.sequenceNumber, toStation?.sequenceNumber],
    queryFn: () =>
      inventoryApi.getSeats(scheduleId, {
        ...(fromStation ? { fromSeq: fromStation.sequenceNumber } : {}),
        ...(toStation ? { toSeq: toStation.sequenceNumber } : {}),
      }),
    enabled: hasSegment,
  });

  const allSeats = seatsQuery.data?.seats ?? [];
  const filteredSeats = useMemo(
    () => (berthFilter ? allSeats.filter((s) => s.seatType === berthFilter) : allSeats),
    [allSeats, berthFilter],
  );

  const counts = useMemo(() => {
    let available = 0;
    let locked = 0;
    let booked = 0;
    for (const s of allSeats) {
      const avail = s.segmentStatus ? s.segmentStatus === 'AVAILABLE' : s.status === 'AVAILABLE';
      if (avail) available++;
      else if (s.status === 'LOCKED') locked++;
      else booked++;
    }
    return { available, locked, booked };
  }, [allSeats]);

  const selectedList = Array.from(selectedSeats.values());
  const selectedIds = useMemo(() => new Set(selectedSeats.keys()), [selectedSeats]);
  const totalAmount = selectedList.reduce((sum, s) => sum + Number(s.price), 0);

  const handleToggleSeat = (seat: SeatItem) => {
    const ok = toggleSeat(seat);
    if (!ok) {
      toast.warn(`Maximum ${MAX_SEATS_PER_BOOKING} berths per booking`);
    }
  };

  if (!hasSegment) {
    return (
      <EmptyState
        icon={<TrainFront className="h-5 w-5" strokeWidth={1.75} />}
        title="Segment details missing"
        description="Choose a train from Search so Rail Yatra can calculate live segment-aware berth availability."
        action={
          <Button variant="primary" onClick={() => navigate('/search')}>
            Back to search
          </Button>
        }
        className="mx-auto max-w-lg py-16"
      />
    );
  }

  return (
    <div className="space-y-5 pb-24 lg:pb-0">
      {/* Compact header bar */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate(-1)}
              aria-label="Back to search results"
              className="mr-1 rounded-md p-1 text-[#667085] hover:bg-[#F1F3F6] hover:text-[#0B1220] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <h1 className="font-display text-lg font-semibold text-[#0B1220]">
              {selectedTrain?.trainName ?? 'Coach selection'}
            </h1>
            {selectedTrain?.trainNumber && (
              <span className="rounded bg-[#F1F3F6] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#475467]">
                {selectedTrain.trainNumber}
              </span>
            )}
            {selectedTrain?.coachName && (
              <span className="rounded border border-[#E3E7ED] px-1.5 py-0.5 text-[11px] font-medium text-[#475467]">
                Coach {selectedTrain.coachName}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-7 text-xs text-[#667085]">
            <span className="inline-flex items-center gap-1 font-medium text-[#0B1220]">
              {fromStation?.code}
              <ArrowRight className="h-3 w-3 text-[#98A2B3]" strokeWidth={1.75} />
              {toStation?.code}
            </span>
            {selectedTrain?.departureDate && (
              <>
                <span>·</span>
                <span className="tabular">{formatDate(selectedTrain.departureDate)}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone="open">
            <span className="tabular">{counts.available} available</span>
          </StatusBadge>
          <StatusBadge tone="warn">
            <span className="tabular">{counts.locked} locked</span>
          </StatusBadge>
          <StatusBadge tone="neutral">
            <span className="tabular">{counts.booked} booked</span>
          </StatusBadge>
        </div>
      </div>

      {/* Filter pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        <button
          type="button"
          onClick={() => setBerthFilter('')}
          className={cn(
            'h-7 rounded-full border px-3 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
            !berthFilter
              ? 'border-[#0B1220] bg-[#0B1220] text-white'
              : 'border-[#E3E7ED] bg-white text-[#475467] hover:border-[#CBD2DC]',
          )}
        >
          All ({allSeats.length})
        </button>
        {SEAT_TYPES.map((st) => {
          const active = berthFilter === st;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setBerthFilter(st)}
              className={cn(
                'h-7 rounded-full border px-3 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
                active
                  ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                  : 'border-[#E3E7ED] bg-white text-[#475467] hover:border-[#CBD2DC]',
              )}
            >
              {formatSeatType(st)}
            </button>
          );
        })}
      </div>

      {/* Main coach layout + sticky desktop selection panel */}
      <div className="grid gap-5 lg:grid-cols-[1fr_320px] lg:items-start">
        {seatsQuery.isLoading ? (
          <div className="surface-card space-y-3 p-6">
            {Array.from({ length: 3 }).map((_, idx) => (
              <Skeleton key={idx} className="h-32 w-full rounded-xl" />
            ))}
          </div>
        ) : seatsQuery.error ? (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]">
            {seatsQuery.error instanceof Error ? seatsQuery.error.message : 'Unable to load seats'}
          </div>
        ) : (
          <CoachMap
            seats={filteredSeats}
            selectedIds={selectedIds}
            onToggleSeat={handleToggleSeat}
          />
        )}

        {/* Desktop sticky SelectionPanel */}
        <aside className="surface-card hidden space-y-4 p-5 lg:sticky lg:top-[80px] lg:block">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0B1220]">Selected berths</h2>
            <span className="font-mono text-xs text-[#667085] tabular">
              {selectedList.length} / {MAX_SEATS_PER_BOOKING}
            </span>
          </div>

          {selectedList.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#667085]">
              Pick up to {MAX_SEATS_PER_BOOKING} available berths from the coach map.
            </p>
          ) : (
            <ul className="divide-y divide-[#E3E7ED]">
              {selectedList.map((seat) => (
                <li key={seat.seatId} className="flex items-center justify-between py-2.5">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#EFF6FF] font-mono text-xs font-semibold text-[#1D4ED8] tabular">
                      {formatSeatNumber(seat.seatNumber)}
                    </span>
                    <div>
                      <p className="text-xs font-medium text-[#0B1220]">
                        {formatSeatType(seat.seatType)}
                      </p>
                      <p className="font-mono text-[10px] text-[#667085]">
                        {formatSeatCode(seat.seatType)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-medium text-[#0B1220] tabular">
                      {formatCurrency(seat.price)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeSeat(seat.seatId)}
                      aria-label={`Remove seat ${seat.seatNumber}`}
                      className="rounded p-1 text-[#667085] hover:bg-[#F1F3F6] hover:text-[#B91C1C] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="border-t border-[#E3E7ED] pt-3 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#667085]">Total fare</span>
              <span className="font-mono text-lg font-semibold text-[#0B1220] tabular">
                {formatCurrency(totalAmount)}
              </span>
            </div>
            <Button
              variant="primary"
              size="lg"
              disabled={selectedList.length === 0}
              onClick={() => navigate('/booking')}
              className="w-full"
            >
              Continue to passengers
            </Button>
          </div>
        </aside>
      </div>

      {/* Mobile bottom checkout dock */}
      <div className="floating-surface fixed inset-x-0 bottom-0 z-30 border-t border-[#E3E7ED] px-4 py-3 lg:hidden">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-4">
          <div>
            <p className="text-xs text-[#667085] tabular">
              {selectedList.length} / {MAX_SEATS_PER_BOOKING} selected
            </p>
            <p className="font-mono text-base font-semibold text-[#0B1220] tabular">
              {formatCurrency(totalAmount)}
            </p>
          </div>
          <Button
            variant="primary"
            disabled={selectedList.length === 0}
            onClick={() => navigate('/booking')}
          >
            Continue to passengers
          </Button>
        </div>
      </div>
    </div>
  );
}
