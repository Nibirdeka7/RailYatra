import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { inventoryApi } from '../api/inventory.api';
import { useBookingStore } from '../store/booking.store';
import {
  MAX_SEATS_PER_BOOKING,
  SEAT_STATUS_COLORS,
  SEAT_TYPES,
  type SeatType,
} from '../utils/constants';
import { formatCurrency, formatSeatType } from '../utils/format';

export function SeatSelectionPage() {
  const { scheduleId = '' } = useParams();
  const navigate = useNavigate();
  const { selectedTrain, fromStation, toStation, selectedSeats, toggleSeat } = useBookingStore();
  const [seatTypeFilter, setSeatTypeFilter] = useState<SeatType | ''>('');
  const [warning, setWarning] = useState<string | null>(null);

  const seatsQuery = useQuery({
    queryKey: ['seats', scheduleId, fromStation?.sequenceNumber, toStation?.sequenceNumber, seatTypeFilter],
    queryFn: () =>
      inventoryApi.getSeats(scheduleId, {
        ...(fromStation ? { fromSeq: fromStation.sequenceNumber } : {}),
        ...(toStation ? { toSeq: toStation.sequenceNumber } : {}),
        ...(seatTypeFilter ? { seatType: seatTypeFilter } : {}),
      }),
    enabled: Boolean(scheduleId),
  });

  const selectedArray = Array.from(selectedSeats.values());
  const totalPrice = selectedArray.reduce((sum, s) => sum + Number(s.price), 0);

  return (
    <div className="space-y-6">
      <div className="card flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-primary-900">
            {selectedTrain ? `${selectedTrain.trainName} (${selectedTrain.trainNumber})` : 'Select Seats'}
          </h1>
          {fromStation && toStation && (
            <p className="text-sm text-gray-600">
              Segment: <strong>{fromStation.code}</strong> (stop #{fromStation.sequenceNumber}) →{' '}
              <strong>{toStation.code}</strong> (stop #{toStation.sequenceNumber})
            </p>
          )}
        </div>
        <select
          value={seatTypeFilter}
          onChange={(e) => setSeatTypeFilter(e.target.value as SeatType | '')}
          className="input-field w-44"
        >
          <option value="">All Berth Types</option>
          {SEAT_TYPES.map((st) => (
            <option key={st} value={st}>
              {formatSeatType(st)}
            </option>
          ))}
        </select>
      </div>

      {warning && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
          {warning}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card lg:col-span-2 space-y-4">
          <div className="flex flex-wrap gap-3 text-xs text-gray-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-green-500" /> Available
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-primary-700" /> Selected
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded bg-gray-300" /> Unavailable
            </span>
          </div>

          {seatsQuery.isLoading ? (
            <p className="text-sm text-gray-500">Loading live seat map…</p>
          ) : (
            <div className="grid grid-cols-4 gap-3 sm:grid-cols-6">
              {(seatsQuery.data?.seats ?? []).map((seat) => {
                const isSelected = selectedSeats.has(seat.seatId);
                const isAvailable = (seat.segmentStatus ?? seat.status) === 'AVAILABLE';
                const colorClass = isSelected
                  ? SEAT_STATUS_COLORS['SELECTED']
                  : isAvailable
                    ? SEAT_STATUS_COLORS['AVAILABLE']
                    : SEAT_STATUS_COLORS['UNAVAILABLE'];

                return (
                  <button
                    key={seat.seatId}
                    type="button"
                    disabled={!isAvailable && !isSelected}
                    onClick={() => {
                      const ok = toggleSeat(seat);
                      setWarning(ok ? null : `Maximum ${MAX_SEATS_PER_BOOKING} seats per booking.`);
                    }}
                    className={`rounded-lg p-2.5 text-center transition ${colorClass}`}
                  >
                    <div className="text-sm font-bold">#{seat.seatNumber}</div>
                    <div className="text-[10px] opacity-90">{formatSeatType(seat.seatType)}</div>
                    <div className="text-[10px] font-semibold">{formatCurrency(seat.price)}</div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="card h-fit space-y-4">
          <h2 className="font-bold text-primary-900">Selection Summary</h2>
          {selectedArray.length === 0 ? (
            <p className="text-xs text-gray-500">Select up to {MAX_SEATS_PER_BOOKING} seats.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {selectedArray.map((s) => (
                <li key={s.seatId} className="flex justify-between">
                  <span>
                    Seat #{s.seatNumber} ({formatSeatType(s.seatType)})
                  </span>
                  <span className="font-semibold">{formatCurrency(s.price)}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="flex justify-between border-t border-gray-200 pt-3 font-bold text-primary-900">
            <span>Total</span>
            <span>{formatCurrency(totalPrice)}</span>
          </div>

          <button
            type="button"
            disabled={selectedArray.length === 0}
            onClick={() => navigate('/booking')}
            className="btn-accent w-full"
          >
            Continue to Passengers
          </button>
        </div>
      </div>
    </div>
  );
}
