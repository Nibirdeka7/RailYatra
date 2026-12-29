import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, CreditCard, ExternalLink, FlaskConical } from 'lucide-react';
import { bookingApi } from '../../api/booking.api';
import { useAuthStore } from '../../store/auth.store';
import type { PaymentReadyArtifact } from '../../store/chat.store';
import { formatCountdown, formatCurrency } from '../../utils/format';
import { loadRazorpayScript, openRazorpayCheckout } from '../../utils/razorpay';

export function PaymentReadyCard({ payment }: { payment: PaymentReadyArtifact }) {
  const { user } = useAuthStore();
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    Math.max(0, Math.floor((new Date(payment.lockExpiresAt).getTime() - Date.now()) / 1000)),
  );
  const [paying, setPaying] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = setInterval(() => {
      setSecondsLeft(
        Math.max(0, Math.floor((new Date(payment.lockExpiresAt).getTime() - Date.now()) / 1000)),
      );
    }, 1000);
    return () => clearInterval(id);
  }, [payment.lockExpiresAt]);

  const handleSandboxPay = async () => {
    setPaying(true);
    setError(null);
    try {
      const res = await bookingApi.sandboxPay(payment.bookingId);
      setStatusMessage(`Payment status: ${res.status}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sandbox payment failed');
    } finally {
      setPaying(false);
    }
  };

  const handleRazorpayPay = async () => {
    setPaying(true);
    setError(null);
    try {
      const booking = await bookingApi.getBooking(payment.bookingId);
      const orderId = booking.paymentOrder?.gatewayOrderId ?? payment.razorpayOrderId;
      const keyId =
        booking.paymentOrder?.keyId ?? (import.meta.env.VITE_RAZORPAY_KEY_ID as string | undefined);
      if (!orderId || !keyId) {
        throw new Error('Razorpay checkout credentials unavailable; use the payment link below.');
      }

      await loadRazorpayScript();
      openRazorpayCheckout({
        keyId,
        orderId,
        amountInRupees: Number(payment.amount),
        currency: payment.currency,
        description: `Rail Genie PNR ${payment.pnr}`,
        user,
        onSuccess: (resp) => {
          void (async () => {
            try {
              const verify = await bookingApi.verifyPayment(payment.bookingId, {
                razorpayPaymentId: resp.razorpay_payment_id,
                razorpaySignature: resp.razorpay_signature,
              });
              setStatusMessage(`Payment verified: ${verify.status}`);
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Verification failed');
            } finally {
              setPaying(false);
            }
          })();
        },
        onDismiss: () => setPaying(false),
        onFailure: () => {
          setError('Payment failed or was cancelled.');
          setPaying(false);
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start checkout');
      setPaying(false);
    }
  };

  return (
    <div className="rounded-xl border-2 border-accent-300 bg-accent-50/50 p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-accent-800">
            Seats Held · Complete Payment
          </div>
          <div className="text-base font-bold text-gray-900">PNR: {payment.pnr}</div>
        </div>
        <div className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-1 text-xs font-mono font-semibold text-orange-800">
          <Clock className="h-3.5 w-3.5" />
          {formatCountdown(secondsLeft)}
        </div>
      </div>

      {statusMessage && (
        <div className="rounded-lg bg-green-50 border border-green-200 px-3 py-2 text-xs font-semibold text-green-800">
          {statusMessage}
        </div>
      )}
      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {payment.sandboxMode ? (
          <button
            type="button"
            disabled={paying || secondsLeft === 0}
            onClick={() => void handleSandboxPay()}
            className="btn-accent py-2 text-xs"
          >
            <FlaskConical className="h-4 w-4" />
            Simulate Sandbox Pay {formatCurrency(payment.amount)}
          </button>
        ) : (
          <button
            type="button"
            disabled={paying || secondsLeft === 0}
            onClick={() => void handleRazorpayPay()}
            className="btn-primary py-2 text-xs"
          >
            <CreditCard className="h-4 w-4" />
            Pay {formatCurrency(payment.amount)}
          </button>
        )}

        {payment.paymentLinkUrl && (
          <a
            href={payment.paymentLinkUrl}
            target="_blank"
            rel="noreferrer"
            className="btn-secondary py-2 text-xs"
          >
            Payment Link
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}

        <Link to={`/bookings/${payment.bookingId}`} className="btn-secondary py-2 text-xs">
          View Booking
        </Link>
      </div>
    </div>
  );
}
