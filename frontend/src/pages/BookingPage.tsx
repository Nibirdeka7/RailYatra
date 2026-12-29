import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  bookingApi,
  type BookingPreviewResponse,
  type PassengerPayload,
} from '../api/booking.api';
import { useBookingStore } from '../store/booking.store';
import { formatCurrency, formatSeatType } from '../utils/format';

export function BookingPage() {
  const navigate = useNavigate();
  const { scheduleId, fromStation, toStation, selectedSeats, reset } = useBookingStore();
  const seatList = Array.from(selectedSeats.values());

  const [passengers, setPassengers] = useState<PassengerPayload[]>(() =>
    seatList.map(() => ({ name: '', age: 30, gender: 'MALE' })),
  );
  const [preview, setPreview] = useState<BookingPreviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!scheduleId || !fromStation || !toStation || seatList.length === 0) {
    return (
      <div className="card text-center space-y-3">
        <p className="text-sm text-gray-600">No seats selected yet.</p>
        <button type="button" onClick={() => navigate('/search')} className="btn-primary">
          Search Trains
        </button>
      </div>
    );
  }

  const updatePassenger = (idx: number, patch: Partial<PassengerPayload>) => {
    setPreview(null);
    setPassengers((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)));
  };

  const handlePreview = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const result = await bookingApi.previewBooking({
        scheduleId,
        fromStationId: fromStation.stationId,
        toStationId: toStation.stationId,
        seatIds: seatList.map((s) => s.seatId),
        passengers,
      });
      setPreview(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (!preview) return;
    setLoading(true);
    setError(null);
    try {
      const created = await bookingApi.createBooking({
        scheduleId,
        fromStationId: fromStation.stationId,
        toStationId: toStation.stationId,
        seatIds: seatList.map((s) => s.seatId),
        passengers,
        confirmationId: preview.confirmationId,
        idempotencyKey: `web-${preview.confirmationId}`,
      });
      reset();
      navigate(`/bookings/${created.bookingId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Booking creation failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold text-primary-900">Passenger Details & Confirmation</h1>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <form onSubmit={(e) => void handlePreview(e)} className="space-y-4">
        {seatList.map((seat, idx) => (
          <div key={seat.seatId} className="card space-y-3">
            <div className="text-sm font-bold text-primary-900">
              Seat #{seat.seatNumber} — {formatSeatType(seat.seatType)} ({formatCurrency(seat.price)})
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                placeholder="Full name"
                value={passengers[idx]?.name ?? ''}
                onChange={(e) => updatePassenger(idx, { name: e.target.value })}
                className="input-field"
                required
              />
              <input
                type="number"
                min={1}
                max={120}
                value={passengers[idx]?.age ?? 30}
                onChange={(e) => updatePassenger(idx, { age: Number(e.target.value) })}
                className="input-field"
                required
              />
              <select
                value={passengers[idx]?.gender ?? 'MALE'}
                onChange={(e) =>
                  updatePassenger(idx, {
                    gender: e.target.value as PassengerPayload['gender'],
                  })
                }
                className="input-field"
              >
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>
        ))}

        {!preview ? (
          <button type="submit" disabled={loading} className="btn-primary w-full">
            {loading ? 'Validating & Calculating Fare…' : 'Preview Booking & Fare'}
          </button>
        ) : (
          <div className="card border-2 border-primary-200 bg-primary-50/40 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-bold text-primary-900">
                  {preview.summary.trainName} ({preview.summary.trainNumber})
                </div>
                <div className="text-xs text-gray-600">
                  {preview.summary.fromStation.code} → {preview.summary.toStation.code} ·{' '}
                  {preview.summary.departureDate}
                </div>
              </div>
              <div className="text-xl font-bold text-primary-900">
                {formatCurrency(preview.totalAmount)}
              </div>
            </div>

            {preview.seniorBerthSuggestions.length > 0 && (
              <p className="rounded bg-blue-50 px-3 py-2 text-xs text-blue-800">
                Senior citizen berth suggestion(s):{' '}
                {preview.seniorBerthSuggestions
                  .map((s) => `Seat #${s.seatNumber} (${formatSeatType(s.seatType)})`)
                  .join(', ')}
              </p>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={() => void handleConfirm()}
              className="btn-accent w-full"
            >
              {loading ? 'Holding Seats…' : `Confirm & Hold Seats (${formatCurrency(preview.totalAmount)})`}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
