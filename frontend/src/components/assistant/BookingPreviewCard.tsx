import { CheckCircle2, Info, Train } from 'lucide-react';
import type { PreviewArtifact } from '../../store/chat.store';
import { formatCurrency, formatDate, formatSeatType } from '../../utils/format';

interface BookingPreviewCardProps {
  preview: PreviewArtifact;
  disabled?: boolean;
  onConfirm: () => void;
}

export function BookingPreviewCard({ preview, disabled, onConfirm }: BookingPreviewCardProps) {
  return (
    <div className="rounded-xl border-2 border-primary-200 bg-primary-50/40 p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <Train className="h-5 w-5 text-primary-900" />
          <div>
            <div className="font-bold text-primary-900">
              {preview.summary.trainName} ({preview.summary.trainNumber})
            </div>
            <div className="text-xs text-gray-600">
              {preview.summary.fromStation.name} ({preview.summary.fromStation.code}) →{' '}
              {preview.summary.toStation.name} ({preview.summary.toStation.code}) ·{' '}
              {formatDate(preview.summary.departureDate)}
            </div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-gray-500">Total Fare</div>
          <div className="text-lg font-bold text-primary-900">
            {formatCurrency(preview.totalAmount)}
          </div>
        </div>
      </div>

      <div className="rounded-lg bg-white p-3 border border-primary-100 space-y-1.5 text-xs">
        {preview.seats.map((seat) => (
          <div key={seat.seatId} className="flex items-center justify-between">
            <span>
              <strong>Seat #{seat.seatNumber}</strong> ({formatSeatType(seat.seatType)}) —{' '}
              {seat.passengerName}
            </span>
            <span className="font-semibold text-gray-800">{formatCurrency(seat.price)}</span>
          </div>
        ))}
      </div>

      {preview.seniorBerthSuggestions && preview.seniorBerthSuggestions.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg bg-blue-50 p-2.5 text-xs text-blue-800">
          <Info className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Senior citizen berth suggestion(s):{' '}
            {preview.seniorBerthSuggestions
              .map((s) => `Seat ${s.seatNumber} (${formatSeatType(s.seatType)})`)
              .join(', ')}
          </span>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-[11px] text-gray-500">
          Confirmation handle valid for 5 min
        </span>
        <button
          type="button"
          disabled={disabled}
          onClick={onConfirm}
          className="btn-accent py-2 text-xs"
        >
          <CheckCircle2 className="h-4 w-4" />
          Confirm & Hold Seats
        </button>
      </div>
    </div>
  );
}
