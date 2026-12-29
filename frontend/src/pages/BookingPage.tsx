import { useEffect, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Check, Clock, CreditCard, ShieldCheck } from 'lucide-react';
import { bookingApi } from '../api/booking.api';
import { Button, Input, Select, StatusBadge } from '../components/ui';
import { useAuthStore } from '../store/auth.store';
import { useBookingStore } from '../store/booking.store';
import { toast } from '../store/toast.store';
import type { BookingPreviewResponse, Gender } from '../types/api';
import {
  formatCountdown,
  formatCurrency,
  formatDate,
  formatSeatCode,
  formatSeatNumber,
  formatSeatType,
} from '../utils/format';
import { loadRazorpayScript, openRazorpayCheckout } from '../utils/razorpay';
import { cn } from '../utils/cn';

const passengerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  age: z
    .number({ message: 'Enter a valid age' })
    .int('Whole number')
    .min(1, '1–120')
    .max(120, '1–120'),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
});

const checkoutFormSchema = z.object({
  passengers: z.array(passengerSchema).min(1),
});

type CheckoutFormValues = z.infer<typeof checkoutFormSchema>;

export function BookingPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const selectedTrain = useBookingStore((s) => s.selectedTrain);
  const scheduleId = useBookingStore((s) => s.scheduleId);
  const fromStation = useBookingStore((s) => s.fromStation);
  const toStation = useBookingStore((s) => s.toStation);
  const selectedSeats = useBookingStore((s) => s.selectedSeats);
  const resetBooking = useBookingStore((s) => s.reset);

  const seatList = Array.from(selectedSeats.values());

  const [preview, setPreview] = useState<BookingPreviewResponse | null>(null);
  const [quoteSecondsLeft, setQuoteSecondsLeft] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const form = useForm<CheckoutFormValues>({
    resolver: zodResolver(checkoutFormSchema),
    defaultValues: {
      passengers: seatList.map(() => ({ name: '', age: 30, gender: 'MALE' as Gender })),
    },
  });

  const { fields } = useFieldArray({ control: form.control, name: 'passengers' });
  const watchedPassengers = form.watch('passengers');

  useEffect(() => {
    if (!preview?.expiresAt) {
      setQuoteSecondsLeft(0);
      return;
    }
    const tick = () => {
      setQuoteSecondsLeft(
        Math.max(0, Math.floor((new Date(preview.expiresAt).getTime() - Date.now()) / 1000)),
      );
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [preview?.expiresAt]);

  if (!scheduleId || !fromStation || !toStation || seatList.length === 0) {
    return (
      <div className="surface-card mx-auto max-w-md space-y-4 p-8 text-center">
        <h1 className="font-display text-lg font-semibold text-[#0B1220]">No berths selected</h1>
        <p className="text-xs text-[#667085]">
          Search for a train and pick at least one berth before continuing to checkout.
        </p>
        <Button variant="primary" onClick={() => navigate('/search')}>
          Search trains
        </Button>
      </div>
    );
  }

  const handlePreview = async (values: CheckoutFormValues) => {
    setBusy(true);
    setError(null);
    try {
      const result = await bookingApi.previewBooking({
        scheduleId,
        fromStationId: fromStation.stationId,
        toStationId: toStation.stationId,
        seatIds: seatList.map((s) => s.seatId),
        passengers: values.passengers,
      });
      setPreview(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to validate booking');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAndPay = async () => {
    if (!preview) return;
    if (quoteSecondsLeft === 0) {
      setPreview(null);
      toast.warn('Quote expired', 'Review passenger details to generate a fresh quote.');
      return;
    }

    setBusy(true);
    setError(null);
    let createdBookingId: string | null = null;

    try {
      const created = await bookingApi.createBooking({
        scheduleId,
        fromStationId: fromStation.stationId,
        toStationId: toStation.stationId,
        seatIds: seatList.map((s) => s.seatId),
        passengers: preview.passengers,
        confirmationId: preview.confirmationId,
        idempotencyKey: crypto.randomUUID(),
      });
      createdBookingId = created.bookingId;
      const isSandbox = created.paymentOrder?.gatewayProvider === 'sandbox';

      if (isSandbox) {
        resetBooking();
        navigate(`/bookings/${created.bookingId}`);
        return;
      }

      const keyId =
        created.paymentOrder?.keyId ??
        (import.meta.env.VITE_RAZORPAY_KEY_ID as string | undefined);
      const orderId = created.paymentOrder?.gatewayOrderId;

      if (!keyId || !orderId) {
        resetBooking();
        navigate(`/bookings/${created.bookingId}`);
        return;
      }

      try {
        await loadRazorpayScript();
        resetBooking();
        openRazorpayCheckout({
          keyId,
          orderId,
          amountInRupees: Number(created.totalAmount),
          currency: created.currency,
          description: `Rail Genie PNR ${created.pnr}`,
          user,
          onSuccess: (resp) => {
            void (async () => {
              try {
                await bookingApi.verifyPayment(created.bookingId, {
                  razorpayPaymentId: resp.razorpay_payment_id,
                  razorpaySignature: resp.razorpay_signature,
                });
                toast.success('Payment verified');
              } catch {
                toast.warn('Payment submitted', 'Live status will update shortly.');
              } finally {
                navigate(`/bookings/${created.bookingId}`);
              }
            })();
          },
          onDismiss: () => navigate(`/bookings/${created.bookingId}`),
          onFailure: () => {
            toast.error('Payment failed', 'You can retry from your e-ticket page.');
            navigate(`/bookings/${created.bookingId}`);
          },
        });
      } catch {
        resetBooking();
        navigate(`/bookings/${created.bookingId}`);
      }
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'CONFIRMATION_EXPIRED' || code === 'CONFIRMATION_INVALID') {
        setPreview(null);
      }
      if (createdBookingId) {
        resetBooking();
        navigate(`/bookings/${createdBookingId}`);
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to hold seats');
      setBusy(false);
    }
  };

  const subtotal = seatList.reduce((sum, s) => sum + Number(s.price), 0);
  const step = preview ? 2 : 1;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Minimal 2-step progress strip */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 text-xs font-medium">
          <span
            className={cn(
              'inline-flex items-center gap-1.5',
              step >= 1 ? 'text-[#0B1220]' : 'text-[#667085]',
            )}
          >
            <span
              className={cn(
                'flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10px]',
                step === 2
                  ? 'bg-[#047857] text-white'
                  : 'bg-[#0B1220] text-white',
              )}
            >
              {step === 2 ? <Check className="h-3 w-3" strokeWidth={2.5} /> : '1'}
            </span>
            Passengers
          </span>
          <span className="h-px w-8 bg-[#CBD2DC]" />
          <span
            className={cn(
              'inline-flex items-center gap-1.5',
              step === 2 ? 'text-[#0B1220]' : 'text-[#667085]',
            )}
          >
            <span
              className={cn(
                'flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10px]',
                step === 2
                  ? 'bg-[#0B1220] text-white'
                  : 'border border-[#CBD2DC] bg-white text-[#667085]',
              )}
            >
              2
            </span>
            Review & Pay
          </span>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#B91C1C]">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px] lg:items-start">
        {/* Left column */}
        {step === 1 ? (
          <form
            onSubmit={(e) => void form.handleSubmit(handlePreview)(e)}
            className="space-y-4"
            noValidate
          >
            {fields.map((field, idx) => {
              const seat = seatList[idx];
              if (!seat) return null;
              const ageVal = Number(watchedPassengers[idx]?.age ?? 0);
              const isSeniorNonLower =
                ageVal >= 60 && seat.seatType !== 'LOWER' && seat.seatType !== 'SIDE_LOWER';

              return (
                <div key={field.id} className="surface-card space-y-4 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#F1F3F6] font-mono text-xs font-semibold text-[#0B1220] tabular">
                        {formatSeatNumber(seat.seatNumber)}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-[#0B1220]">
                          Passenger {idx + 1}
                        </p>
                        <p className="text-xs text-[#667085]">
                          {formatSeatType(seat.seatType)} ({formatSeatCode(seat.seatType)})
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-sm font-medium text-[#0B1220] tabular">
                      {formatCurrency(seat.price)}
                    </span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-[1fr_110px_130px]">
                    <Input
                      id={`passenger-name-${idx}`}
                      label="Full name"
                      placeholder="As on ID proof"
                      autoComplete="name"
                      error={form.formState.errors.passengers?.[idx]?.name?.message}
                      {...form.register(`passengers.${idx}.name`)}
                    />
                    <Input
                      id={`passenger-age-${idx}`}
                      label="Age"
                      type="number"
                      min={1}
                      max={120}
                      className="tabular"
                      error={form.formState.errors.passengers?.[idx]?.age?.message}
                      {...form.register(`passengers.${idx}.age`, { valueAsNumber: true })}
                    />
                    <Select
                      id={`passenger-gender-${idx}`}
                      label="Gender"
                      error={form.formState.errors.passengers?.[idx]?.gender?.message}
                      {...form.register(`passengers.${idx}.gender`)}
                    >
                      <option value="MALE">Male</option>
                      <option value="FEMALE">Female</option>
                      <option value="OTHER">Other</option>
                    </Select>
                  </div>

                  {isSeniorNonLower && (
                    <div className="flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#B45309]">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                      <span>
                        Passenger is 60+. Consider picking a Lower or Side Lower berth for easier
                        access.
                      </span>
                    </div>
                  )}
                </div>
              );
            })}

            <div className="flex justify-end">
              <Button type="submit" variant="primary" size="lg" loading={busy}>
                Continue to review
              </Button>
            </div>
          </form>
        ) : (
          preview && (
            <div className="surface-card space-y-5 p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E7ED] pb-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-[#0B1220]">
                    Review quote
                  </h2>
                  <p className="text-xs text-[#667085]">
                    {preview.summary.trainName} ({preview.summary.trainNumber})
                  </p>
                </div>
                <StatusBadge tone={quoteSecondsLeft <= 60 ? 'danger' : 'warn'}>
                  <Clock className="h-3 w-3" strokeWidth={1.75} />
                  <span className="font-mono tabular">{formatCountdown(quoteSecondsLeft)}</span>
                </StatusBadge>
              </div>

              <div className="divide-y divide-[#E3E7ED] rounded-xl border border-[#E3E7ED]">
                {preview.seats.map((s, idx) => {
                  const pax = preview.passengers[idx];
                  return (
                    <div
                      key={s.seatId}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#F1F3F6] font-mono text-xs font-semibold text-[#0B1220] tabular">
                          {formatSeatNumber(s.seatNumber)}
                        </span>
                        <div>
                          <p className="font-medium text-[#0B1220]">{s.passengerName}</p>
                          <p className="text-xs text-[#667085]">
                            {pax ? `${pax.age} yrs · ${pax.gender}` : ''} · {formatSeatType(s.seatType)}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-sm font-medium text-[#0B1220] tabular">
                        {formatCurrency(s.price)}
                      </span>
                    </div>
                  );
                })}
              </div>

              {preview.seniorBerthSuggestions.length > 0 && (
                <div className="flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#B45309]">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                  <span>
                    Available lower berths for senior traveler:{' '}
                    {preview.seniorBerthSuggestions
                      .map((s) => `#${formatSeatNumber(s.seatNumber)} (${formatSeatCode(s.seatType)})`)
                      .join(', ')}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <Button variant="secondary" disabled={busy} onClick={() => setPreview(null)}>
                  Edit passengers
                </Button>
                <Button
                  variant="cobalt"
                  size="lg"
                  loading={busy}
                  icon={<CreditCard className="h-4 w-4" strokeWidth={1.75} />}
                  onClick={() => void handleCreateAndPay()}
                >
                  Hold & pay {formatCurrency(preview.totalAmount)}
                </Button>
              </div>
            </div>
          )
        )}

        {/* Sticky summary sidebar */}
        <aside className="surface-card space-y-4 p-5 lg:sticky lg:top-[80px]">
          <div className="space-y-1 border-b border-[#E3E7ED] pb-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[#0B1220]">
                {selectedTrain?.trainName ?? 'Journey'}
              </p>
              {selectedTrain?.trainNumber && (
                <span className="font-mono text-[11px] text-[#667085]">
                  {selectedTrain.trainNumber}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 pt-1 text-xs font-medium text-[#0B1220]">
              <span>{fromStation.code}</span>
              <ArrowRight className="h-3 w-3 text-[#98A2B3]" strokeWidth={1.75} />
              <span>{toStation.code}</span>
              {selectedTrain?.departureDate && (
                <span className="ml-auto text-[#667085] tabular">
                  {formatDate(selectedTrain.departureDate, 'dd MMM')}
                </span>
              )}
            </div>
          </div>

          <ul className="space-y-2 text-xs">
            {seatList.map((seat) => (
              <li key={seat.seatId} className="flex items-center justify-between text-[#475467]">
                <span>
                  Berth #{formatSeatNumber(seat.seatNumber)} · {formatSeatCode(seat.seatType)}
                </span>
                <span className="font-mono tabular text-[#0B1220]">
                  {formatCurrency(seat.price)}
                </span>
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-between border-t border-[#E3E7ED] pt-3">
            <span className="text-xs font-medium text-[#475467]">Total</span>
            <span className="font-mono text-lg font-semibold text-[#0B1220] tabular">
              {formatCurrency(preview ? preview.totalAmount : subtotal)}
            </span>
          </div>
        </aside>
      </div>
    </div>
  );
}
