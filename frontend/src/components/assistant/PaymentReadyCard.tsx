import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, CreditCard, ExternalLink, FlaskConical } from 'lucide-react';
import { bookingApi } from '../../api/booking.api';
import { useBookingEvents } from '../../hooks/useBookingEvents';
import { useAuthStore } from '../../store/auth.store';
import { toast } from '../../store/toast.store';
import type { BookingStatus, PaymentReadyArtifact } from '../../types/api';
import { BOOKING_STATUS_META } from '../../utils/constants';
import { formatCountdown, formatCurrency } from '../../utils/format';
import { loadRazorpayScript, openRazorpayCheckout } from '../../utils/razorpay';
import { Button, CopyButton, StatusBadge } from '../ui';

interface PaymentReadyCardProps {
  payment: PaymentReadyArtifact;
  statusOverride?: string;
}

export function PaymentReadyCard({ payment, statusOverride }: PaymentReadyCardProps) {
  const user = useAuthStore((s) => s.user);
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    Math.max(0, Math.floor((new Date(payment.lockExpiresAt).getTime() - Date.now()) / 1000)),
  );
  const [paying, setPaying] = useState(false);
  const [liveStatus, setLiveStatus] = useState<string>(statusOverride ?? 'PAYMENT_PENDING');
  const [error, setError] = useState<string | null>(null);

  const { latestEvent } = useBookingEvents(payment.bookingId, liveStatus === 'PAYMENT_PENDING');

  useEffect(() => {
    if (statusOverride) {
      setLiveStatus(statusOverride);
    }
  }, [statusOverride]);

  useEffect(() => {
    if (latestEvent?.status) {
      setLiveStatus(String(latestEvent.status));
    }
  }, [latestEvent]);

  useEffect(() => {
    if (liveStatus !== 'PAYMENT_PENDING') return;
    const id = setInterval(() => {
      setSecondsLeft(
        Math.max(0, Math.floor((new Date(payment.lockExpiresAt).getTime() - Date.now()) / 1000)),
      );
    }, 1000);
    return () => clearInterval(id);
  }, [payment.lockExpiresAt, liveStatus]);

  const meta = BOOKING_STATUS_META[liveStatus as BookingStatus] ?? {
    label: liveStatus,
    tone: 'neutral' as const,
  };
  const canPay = liveStatus === 'PAYMENT_PENDING' && secondsLeft > 0;

  const handleSandboxPay = async () => {
    setPaying(true);
    setError(null);
    try {
      const res = await bookingApi.sandboxPay(payment.bookingId);
      setLiveStatus(res.status);
      toast.success('Sandbox payment captured');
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
        throw new Error('Checkout unavailable. Use the payment link below.');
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
              setLiveStatus(verify.status);
              toast.success('Payment verified');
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
    <div className="surface-card overflow-hidden rounded-xl border-[#CBD2DC]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E7ED] bg-[#0B1220] px-4 py-3 text-white">
        <div className="flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-widest text-[#94A3B8]">PNR</span>
          <span className="font-mono text-sm font-semibold tracking-wider">{payment.pnr}</span>
          <CopyButton
            value={payment.pnr}
            iconOnly
            label={`Copy PNR ${payment.pnr}`}
            className="border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"
          />
        </div>
        <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
      </div>

      <div className="space-y-3 p-4">
        {liveStatus === 'PAYMENT_PENDING' && (
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 text-[#B45309]">
              <Clock className="h-3.5 w-3.5" strokeWidth={1.75} />
              Hold expires in
            </span>
            <span className="font-mono font-semibold text-[#0B1220] tabular">
              {formatCountdown(secondsLeft)}
            </span>
          </div>
        )}

        {error && (
          <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {canPay &&
            (payment.sandboxMode ? (
              <Button
                variant="cobalt"
                size="sm"
                loading={paying}
                icon={<FlaskConical className="h-3.5 w-3.5" strokeWidth={1.75} />}
                onClick={() => void handleSandboxPay()}
              >
                Simulate sandbox pay {formatCurrency(payment.amount)}
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                loading={paying}
                icon={<CreditCard className="h-3.5 w-3.5" strokeWidth={1.75} />}
                onClick={() => void handleRazorpayPay()}
              >
                Pay {formatCurrency(payment.amount)}
              </Button>
            ))}

          {canPay && payment.paymentLinkUrl && (
            <a
              href={payment.paymentLinkUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E3E7ED] bg-white px-3 text-xs font-medium text-[#0B1220] hover:bg-[#F1F3F6]"
            >
              Payment link
              <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
            </a>
          )}

          <Link
            to={`/bookings/${payment.bookingId}`}
            className="inline-flex h-8 items-center rounded-lg border border-[#E3E7ED] bg-white px-3 text-xs font-medium text-[#475467] hover:bg-[#F1F3F6] hover:text-[#0B1220]"
          >
            View e-ticket
          </Link>
        </div>
      </div>
    </div>
  );
}
