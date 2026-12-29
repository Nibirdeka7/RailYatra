import { useEffect, useState } from 'react';
import { ArrowRight, Check, Clock, ShieldCheck } from 'lucide-react';
import type { PreviewArtifact } from '../../types/api';
import {
  formatCountdown,
  formatCurrency,
  formatDate,
  formatSeatCode,
  formatSeatNumber,
} from '../../utils/format';
import { Button, StatusBadge } from '../ui';

interface BookingPreviewCardProps {
  preview: PreviewArtifact;
  disabled?: boolean;
  onConfirm: () => void;
  onChangeDetails: () => void;
}

export function BookingPreviewCard({
  preview,
  disabled = false,
  onConfirm,
  onChangeDetails,
}: BookingPreviewCardProps) {
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    Math.max(0, Math.floor((new Date(preview.expiresAt).getTime() - Date.now()) / 1000)),
  );

  useEffect(() => {
    const id = setInterval(() => {
      setSecondsLeft(
        Math.max(0, Math.floor((new Date(preview.expiresAt).getTime() - Date.now()) / 1000)),
      );
    }, 1000);
    return () => clearInterval(id);
  }, [preview.expiresAt]);

  return (
    <div className="surface-card overflow-hidden rounded-xl border-[#CBD2DC]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E3E7ED] bg-[#F6F7F9]/70 px-4 py-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-[#0B1220]">
              {preview.summary.trainName}
            </span>
            <span className="font-mono text-[11px] text-[#667085]">
              {preview.summary.trainNumber}
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[#475467]">
            <span className="font-medium text-[#0B1220]">{preview.summary.fromStation.code}</span>
            <ArrowRight className="h-3 w-3 text-[#98A2B3]" strokeWidth={1.75} />
            <span className="font-medium text-[#0B1220]">{preview.summary.toStation.code}</span>
            <span>·</span>
            <span className="tabular">{formatDate(preview.summary.departureDate, 'dd MMM')}</span>
          </div>
        </div>

        <StatusBadge tone={secondsLeft === 0 ? 'danger' : secondsLeft <= 60 ? 'warn' : 'neutral'}>
          <Clock className="h-3 w-3" strokeWidth={1.75} />
          <span className="font-mono tabular">{formatCountdown(secondsLeft)}</span>
        </StatusBadge>
      </div>

      <div className="space-y-3 p-4">
        <div className="flex flex-wrap gap-1.5">
          {preview.seats.map((seat) => (
            <span
              key={seat.seatId}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E7ED] bg-[#F6F7F9] px-2.5 py-1 text-xs text-[#0B1220]"
            >
              <span className="font-mono font-semibold tabular">
                #{formatSeatNumber(seat.seatNumber)}
              </span>
              <span className="text-[#475467]">{formatSeatCode(seat.seatType)}</span>
              <span className="text-[#667085]">· {seat.passengerName}</span>
            </span>
          ))}
        </div>

        {preview.seniorBerthSuggestions && preview.seniorBerthSuggestions.length > 0 && (
          <div className="flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[11px] text-[#B45309]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>
              Senior berth option(s):{' '}
              {preview.seniorBerthSuggestions
                .map((s) => `#${formatSeatNumber(s.seatNumber)} (${formatSeatCode(s.seatType)})`)
                .join(', ')}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-[#E3E7ED] pt-3">
          <div>
            <p className="text-[11px] text-[#667085]">Total fare</p>
            <p className="font-mono text-base font-semibold text-[#0B1220] tabular">
              {formatCurrency(preview.totalAmount)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" disabled={disabled} onClick={onChangeDetails}>
              Change details
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={disabled || secondsLeft === 0}
              icon={<Check className="h-3.5 w-3.5" strokeWidth={2} />}
              onClick={onConfirm}
            >
              Confirm & hold seats
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
