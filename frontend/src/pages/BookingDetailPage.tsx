import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  CreditCard,
  ExternalLink,
  FlaskConical,
  Printer,
} from 'lucide-react';
import { bookingApi } from '../api/booking.api';
import { BrandMark } from '../components/brand/BrandMark';
import { Button, CopyButton, Modal, Skeleton, StatusBadge } from '../components/ui';
import { useBookingEvents } from '../hooks/useBookingEvents';
import { useAuthStore } from '../store/auth.store';
import { toast } from '../store/toast.store';
import { BOOKING_STATUS_META } from '../utils/constants';
import { cn } from '../utils/cn';
import {
  formatCountdown,
  formatCurrency,
  formatDate,
  formatSeatCode,
  formatSeatNumber,
  formatSeatType,
} from '../utils/format';
import { loadRazorpayScript, openRazorpayCheckout } from '../utils/razorpay';

const LIFECYCLE_STEPS = [
  { key: 'HELD', label: 'Seats held' },
  { key: 'PAYMENT_PENDING', label: 'Payment pending' },
  { key: 'CONFIRMING', label: 'Confirming' },
  { key: 'CONFIRMED', label: 'Confirmed' },
] as const;

function stepIndexForStatus(status: string): number {
  if (status === 'CONFIRMED') return 3;
  if (status === 'CONFIRMING') return 2;
  if (status === 'PAYMENT_PENDING') return 1;
  return 0;
}

export function BookingDetailPage() {
  const { bookingId = '' } = useParams();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const [busy, setBusy] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);

  const query = useQuery({
    queryKey: ['booking', bookingId],
    queryFn: () => bookingApi.getBooking(bookingId),
    enabled: Boolean(bookingId),
  });

  const booking = query.data;
  const { latestEvent, connected } = useBookingEvents(bookingId, Boolean(bookingId && booking));

  useEffect(() => {
    if (latestEvent?.status && latestEvent.status !== booking?.status) {
      void queryClient.invalidateQueries({ queryKey: ['booking', bookingId] });
    }
  }, [latestEvent, booking?.status, queryClient, bookingId]);

  useEffect(() => {
    if (!booking?.lockExpiresAt || booking.status !== 'PAYMENT_PENDING') {
      setSecondsLeft(0);
      return;
    }
    let invalidated = false;
    const tick = () => {
      const left = Math.max(
        0,
        Math.floor((new Date(booking.lockExpiresAt!).getTime() - Date.now()) / 1000),
      );
      setSecondsLeft(left);
      if (left === 0 && !invalidated) {
        invalidated = true;
        void queryClient.invalidateQueries({ queryKey: ['booking', bookingId] });
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [booking?.lockExpiresAt, booking?.status, queryClient, bookingId]);

  if (query.isLoading) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="surface-card mx-auto max-w-md p-8 text-center space-y-3">
        <p className="text-sm font-medium text-[#0B1220]">Booking not found</p>
        <Link to="/bookings">
          <Button variant="secondary" size="sm">
            Back to bookings
          </Button>
        </Link>
      </div>
    );
  }

  const meta = BOOKING_STATUS_META[booking.status] ?? {
    label: booking.status,
    tone: 'neutral' as const,
  };
  const isTerminalNegative =
    booking.status === 'EXPIRED' ||
    booking.status === 'CANCELLED' ||
    booking.status === 'FAILED' ||
    booking.status === 'CANCELLING';
  const isSandbox = booking.paymentOrder?.gatewayProvider === 'sandbox';
  const currentStep = stepIndexForStatus(booking.status);

  const handleCancel = async () => {
    setBusy(true);
    setActionError(null);
    try {
      const res = await bookingApi.cancelBooking(booking.id);
      await queryClient.invalidateQueries({ queryKey: ['booking', bookingId] });
      toast.success(
        'Booking cancelled',
        res.refundQueued ? 'A refund job has been queued.' : undefined,
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to cancel booking');
    } finally {
      setBusy(false);
      setCancelOpen(false);
    }
  };

  const handleSandboxPay = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await bookingApi.sandboxPay(booking.id);
      await queryClient.invalidateQueries({ queryKey: ['booking', bookingId] });
      toast.success('Sandbox payment captured');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Sandbox payment failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRazorpayPay = async () => {
    const orderId = booking.paymentOrder?.gatewayOrderId;
    const keyId =
      booking.paymentOrder?.keyId ?? (import.meta.env.VITE_RAZORPAY_KEY_ID as string | undefined);
    if (!orderId || !keyId) {
      setActionError('Checkout credentials unavailable. Use the payment link below.');
      return;
    }

    setBusy(true);
    setActionError(null);
    try {
      await loadRazorpayScript();
      openRazorpayCheckout({
        keyId,
        orderId,
        amountInRupees: Number(booking.totalAmount),
        currency: booking.paymentOrder?.currency ?? 'INR',
        description: `Rail Yatra PNR ${booking.pnr}`,
        user,
        onSuccess: (resp) => {
          void (async () => {
            try {
              await bookingApi.verifyPayment(booking.id, {
                razorpayPaymentId: resp.razorpay_payment_id,
                razorpaySignature: resp.razorpay_signature,
              });
              await queryClient.invalidateQueries({ queryKey: ['booking', bookingId] });
              toast.success('Payment verified');
            } catch (err) {
              setActionError(err instanceof Error ? err.message : 'Verification failed');
            } finally {
              setBusy(false);
            }
          })();
        },
        onDismiss: () => setBusy(false),
        onFailure: () => {
          setActionError('Payment failed or was cancelled.');
          setBusy(false);
        },
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to start checkout');
      setBusy(false);
    }
  };

  const seatById = new Map(booking.seats.map((s) => [s.seatId, s]));

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="no-print flex items-center justify-between">
        <Link
          to="/bookings"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475467] hover:text-[#0B1220]"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
          All bookings
        </Link>
        <span className="inline-flex items-center gap-1.5 text-[11px] text-[#667085]">
          <span
            className={cn(
              'h-1.5 w-1.5 rounded-full',
              connected ? 'bg-[#10B981]' : 'bg-[#98A2B3]',
            )}
          />
          {connected ? 'Live updates' : 'Reconnecting'}
        </span>
      </div>

      {/* Digital Boarding Pass */}
      <article className="print-ticket surface-card overflow-hidden rounded-2xl">
        {/* Dark top band */}
        <div className="print-dark-band bg-[#0B1220] px-6 py-5 text-white">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <BrandMark inverted className="h-6 w-6" />
              <div>
                <h1 className="font-display text-base font-semibold tracking-tight text-white">
                  {booking.trainName}
                </h1>
                <p className="font-mono text-xs text-[#94A3B8]">#{booking.trainNumber}</p>
              </div>
            </div>

            <div className="flex flex-col items-end gap-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] uppercase tracking-widest text-[#94A3B8]">PNR</span>
                <span className="font-mono text-sm font-semibold tracking-wider text-white">
                  {booking.pnr}
                </span>
                <CopyButton
                  value={booking.pnr}
                  iconOnly
                  label={`Copy PNR ${booking.pnr}`}
                  className="no-print border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                />
              </div>
              <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
            </div>
          </div>
        </div>

        {/* Route strip */}
        <div className="px-6 py-6">
          <div className="flex items-center gap-4">
            <div>
              <p className="font-mono text-2xl font-semibold text-[#0B1220]">
                {booking.fromStation?.code ?? '—'}
              </p>
              <p className="text-xs text-[#667085]">{booking.fromStation?.name ?? 'Origin'}</p>
            </div>

            <div className="flex flex-1 flex-col items-center gap-1.5">
              <span className="text-xs font-medium text-[#475467] tabular">
                {formatDate(booking.departureDate, 'dd MMM yyyy')}
              </span>
              <div className="flex w-full items-center gap-1.5">
                <span className="h-2 w-2 rounded-full border-2 border-[#0B1220] bg-white" />
                <span className="h-px flex-1 border-t border-dashed border-[#CBD2DC]" />
                <ArrowRight className="h-3.5 w-3.5 text-[#475467]" strokeWidth={1.75} />
              </div>
            </div>

            <div className="text-right">
              <p className="font-mono text-2xl font-semibold text-[#0B1220]">
                {booking.toStation?.code ?? '—'}
              </p>
              <p className="text-xs text-[#667085]">{booking.toStation?.name ?? 'Destination'}</p>
            </div>
          </div>
        </div>

        {/* Perforated tear-line */}
        <div className="ticket-cutout border-t border-dashed border-[#CBD2DC]" />

        <div className="space-y-5 px-6 py-5">
          {actionError && (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
              {actionError}
            </div>
          )}

          {/* Live status stepper or terminal banner */}
          {isTerminalNegative ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#E3E7ED] bg-[#F1F3F6] px-4 py-3 text-xs text-[#475467]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#667085]" strokeWidth={1.75} />
              <div className="space-y-0.5">
                <p className="font-semibold text-[#0B1220]">Booking {meta.label.toLowerCase()}</p>
                {booking.failureReason && <p>Reason: {booking.failureReason}</p>}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {LIFECYCLE_STEPS.map((st, idx) => {
                const done = idx < currentStep || booking.status === 'CONFIRMED';
                const active = idx === currentStep && booking.status !== 'CONFIRMED';
                return (
                  <div key={st.key} className="space-y-1.5">
                    <div
                      className={cn(
                        'h-1.5 w-full rounded-full transition-colors',
                        done
                          ? 'bg-[#10B981]'
                          : active
                            ? 'bg-[#F59E0B]'
                            : 'bg-[#E3E7ED]',
                      )}
                    />
                    <div className="flex items-center gap-1">
                      {done && (
                        <Check className="h-3 w-3 shrink-0 text-[#047857]" strokeWidth={2.25} />
                      )}
                      <span
                        className={cn(
                          'truncate text-[11px] font-medium',
                          done || active ? 'text-[#0B1220]' : 'text-[#667085]',
                        )}
                      >
                        {st.label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pending payment CTA */}
          {booking.status === 'PAYMENT_PENDING' && (
            <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4">
              <div className="flex items-center gap-2 text-xs font-medium text-[#B45309]">
                <Clock className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>
                  Hold expires in{' '}
                  <strong className="font-mono text-sm tabular">
                    {formatCountdown(secondsLeft)}
                  </strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isSandbox ? (
                  <Button
                    variant="cobalt"
                    size="sm"
                    loading={busy}
                    disabled={secondsLeft === 0}
                    icon={<FlaskConical className="h-3.5 w-3.5" strokeWidth={1.75} />}
                    onClick={() => void handleSandboxPay()}
                  >
                    Simulate sandbox pay
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="sm"
                    loading={busy}
                    disabled={secondsLeft === 0}
                    icon={<CreditCard className="h-3.5 w-3.5" strokeWidth={1.75} />}
                    onClick={() => void handleRazorpayPay()}
                  >
                    Complete payment
                  </Button>
                )}

                {booking.paymentOrder?.gatewayPaymentLinkUrl && (
                  <a
                    href={booking.paymentOrder.gatewayPaymentLinkUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E3E7ED] bg-white px-3 text-xs font-medium text-[#0B1220] hover:bg-[#F1F3F6]"
                  >
                    Payment link
                    <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                  </a>
                )}
              </div>
            </div>
          )}

          {/* Refunds status */}
          {booking.paymentOrder?.refunds && booking.paymentOrder.refunds.length > 0 && (
            <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-xs text-[#1D4ED8] space-y-1">
              <p className="font-semibold">Refund</p>
              {booking.paymentOrder.refunds.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2">
                  <span className="tabular">
                    {formatCurrency(r.amount)} {r.reason ? `· ${r.reason}` : ''}
                  </span>
                  <StatusBadge tone={r.status === 'COMPLETED' ? 'open' : 'cobalt'}>
                    {r.status}
                  </StatusBadge>
                </div>
              ))}
            </div>
          )}

          {/* Tabular manifest */}
          <div className="overflow-x-auto rounded-xl border border-[#E3E7ED]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E3E7ED] bg-[#F1F3F6] text-[11px] font-medium text-[#475467]">
                <tr>
                  <th className="px-4 py-2.5">Passenger</th>
                  <th className="px-4 py-2.5">Age / Gender</th>
                  <th className="px-4 py-2.5">Berth</th>
                  <th className="px-4 py-2.5 text-right">Fare</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E7ED] text-[#0B1220]">
                {booking.passengers.map((p, idx) => {
                  const seat = (p.seatId ? seatById.get(p.seatId) : undefined) ?? booking.seats[idx];
                  return (
                    <tr key={p.id ?? idx}>
                      <td className="px-4 py-3 font-medium">{p.name}</td>
                      <td className="px-4 py-3 text-[#475467] tabular">
                        {p.age} · {p.gender}
                      </td>
                      <td className="px-4 py-3 font-mono tabular">
                        {seat
                          ? `#${formatSeatNumber(seat.seatNumber)} (${formatSeatCode(seat.seatType)} · ${formatSeatType(seat.seatType)})`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular">
                        {seat ? formatCurrency(seat.price) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Fare receipt footer */}
          <div className="flex items-center justify-between border-t border-[#E3E7ED] pt-4">
            <span className="text-xs font-medium text-[#667085]">Total fare</span>
            <span className="font-mono text-xl font-semibold text-[#0B1220] tabular">
              {formatCurrency(booking.totalAmount)}
            </span>
          </div>
        </div>
      </article>

      {/* Actions bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="secondary"
          size="sm"
          icon={<Printer className="h-3.5 w-3.5" strokeWidth={1.75} />}
          onClick={() => window.print()}
        >
          Print ticket
        </Button>

        {(booking.status === 'PAYMENT_PENDING' || booking.status === 'CONFIRMED') && (
          <Button
            variant="danger"
            size="sm"
            onClick={() => setCancelOpen(true)}
          >
            Cancel booking
          </Button>
        )}
      </div>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={`Cancel PNR ${booking.pnr}`}
        description={
          booking.status === 'CONFIRMED'
            ? 'Your berth locks will be released and an automatic refund will be queued.'
            : 'Your active seat hold will be released immediately.'
        }
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={() => setCancelOpen(false)}>
            Keep booking
          </Button>
          <Button variant="danger" loading={busy} onClick={() => void handleCancel()}>
            Confirm cancellation
          </Button>
        </div>
      </Modal>
    </div>
  );
}
