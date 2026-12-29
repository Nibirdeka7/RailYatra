import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, CreditCard, ExternalLink, FlaskConical, Radio } from 'lucide-react';
import { bookingApi } from '../api/booking.api';
import { useBookingEvents } from '../hooks/useBookingEvents';
import { useAuthStore } from '../store/auth.store';
import { BOOKING_STATUS_COLORS } from '../utils/constants';
import { formatCountdown, formatCurrency, formatDate, formatSeatType } from '../utils/format';
import { loadRazorpayScript, openRazorpayCheckout } from '../utils/razorpay';

export function BookingDetailPage() {
  const { bookingId = '' } = useParams();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const query = useQuery({
    queryKey: ['booking', bookingId],
    queryFn: () => bookingApi.getBooking(bookingId),
    enabled: Boolean(bookingId),
  });

  const { latestEvent, connected } = useBookingEvents(bookingId, Boolean(bookingId));

  useEffect(() => {
    if (latestEvent?.status && latestEvent.status !== query.data?.status) {
      void queryClient.invalidateQueries({ queryKey: ['booking', bookingId] });
    }
  }, [latestEvent, query.data?.status, queryClient, bookingId]);

  const booking = query.data;
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  useEffect(() => {
    if (!booking?.lockExpiresAt || booking.status !== 'PAYMENT_PENDING') {
      setSecondsLeft(0);
      return;
    }
    const update = () => {
      setSecondsLeft(
        Math.max(0, Math.floor((new Date(booking.lockExpiresAt!).getTime() - Date.now()) / 1000)),
      );
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [booking?.lockExpiresAt, booking?.status]);

  if (query.isLoading) {
    return <div className="card text-center text-sm text-gray-500">Loading booking…</div>;
  }

  if (!booking) {
    return <div className="card text-center text-sm text-red-600">Booking not found.</div>;
  }

  const isSandbox = booking.paymentOrder?.gatewayProvider === 'sandbox';

  const handleCancel = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await bookingApi.cancelBooking(booking.id);
      await queryClient.invalidateQueries({ queryKey: ['booking', bookingId] });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Cancel failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSandboxPay = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await bookingApi.sandboxPay(booking.id);
      await queryClient.invalidateQueries({ queryKey: ['booking', bookingId] });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Sandbox payment failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRazorpayPay = async () => {
    if (!booking.paymentOrder?.gatewayOrderId) return;
    const keyId =
      booking.paymentOrder.keyId ?? (import.meta.env.VITE_RAZORPAY_KEY_ID as string | undefined);
    if (!keyId) {
      setActionError('Razorpay key missing. Use the Payment Link instead.');
      return;
    }

    setBusy(true);
    setActionError(null);
    try {
      await loadRazorpayScript();
      openRazorpayCheckout({
        keyId,
        orderId: booking.paymentOrder.gatewayOrderId,
        amountInRupees: Number(booking.totalAmount),
        description: `Rail Genie PNR ${booking.pnr}`,
        user,
        onSuccess: (resp) => {
          void (async () => {
            try {
              await bookingApi.verifyPayment(booking.id, {
                razorpayPaymentId: resp.razorpay_payment_id,
                razorpaySignature: resp.razorpay_signature,
              });
              await queryClient.invalidateQueries({ queryKey: ['booking', bookingId] });
            } catch (err) {
              setActionError(err instanceof Error ? err.message : 'Verification failed');
            } finally {
              setBusy(false);
            }
          })();
        },
        onDismiss: () => setBusy(false),
        onFailure: () => {
          setActionError('Payment failed.');
          setBusy(false);
        },
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Checkout failed');
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="card space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs text-gray-500">PNR</div>
            <h1 className="text-2xl font-extrabold font-mono text-primary-900">{booking.pnr}</h1>
            <p className="text-sm text-gray-600">
              {booking.trainName} ({booking.trainNumber}) · {formatDate(booking.departureDate)}
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                BOOKING_STATUS_COLORS[booking.status] ?? 'bg-gray-100 text-gray-800'
              }`}
            >
              {booking.status}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] text-gray-500">
              <Radio className={`h-3 w-3 ${connected ? 'text-green-500' : 'text-gray-400'}`} />
              {connected ? 'Live SSE connected' : 'Offline'}
            </span>
          </div>
        </div>

        {actionError && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {actionError}
          </div>
        )}

        {booking.status === 'PAYMENT_PENDING' && (
          <div className="rounded-xl border border-orange-200 bg-orange-50 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-orange-900 font-semibold">
              <Clock className="h-4 w-4" />
              Hold expires in {formatCountdown(secondsLeft)}
            </div>
            <div className="flex flex-wrap gap-2">
              {isSandbox ? (
                <button
                  type="button"
                  disabled={busy || secondsLeft === 0}
                  onClick={() => void handleSandboxPay()}
                  className="btn-accent py-2 text-xs"
                >
                  <FlaskConical className="h-4 w-4" />
                  Simulate Sandbox Pay ({formatCurrency(booking.totalAmount)})
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy || secondsLeft === 0}
                  onClick={() => void handleRazorpayPay()}
                  className="btn-primary py-2 text-xs"
                >
                  <CreditCard className="h-4 w-4" />
                  Pay {formatCurrency(booking.totalAmount)}
                </button>
              )}

              {booking.paymentOrder?.gatewayPaymentLinkUrl && (
                <a
                  href={booking.paymentOrder.gatewayPaymentLinkUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary py-2 text-xs"
                >
                  Payment Link <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 border-t border-gray-100 pt-4 text-sm">
          <div>
            <div className="text-xs font-semibold uppercase text-gray-500">Seats</div>
            <ul className="mt-1 space-y-1">
              {booking.seats.map((s) => (
                <li key={s.seatId}>
                  Seat #{s.seatNumber} — {formatSeatType(s.seatType)} ({formatCurrency(s.price)})
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div className="text-xs font-semibold uppercase text-gray-500">Passengers</div>
            <ul className="mt-1 space-y-1">
              {booking.passengers.map((p) => (
                <li key={p.id}>
                  {p.name} ({p.age} yrs, {p.gender})
                </li>
              ))}
            </ul>
          </div>
        </div>

        {(booking.status === 'PAYMENT_PENDING' || booking.status === 'CONFIRMED') && (
          <div className="border-t border-gray-100 pt-4 flex justify-end">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCancel()}
              className="btn-danger text-xs"
            >
              Cancel Booking
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
