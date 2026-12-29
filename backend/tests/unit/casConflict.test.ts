import { describe, expect, it, vi } from 'vitest';
import { BookingStatus, PaymentOrderStatus, type Prisma } from '../../src/generated/prisma/client.js';
import {
  casUpdateBooking,
  casUpdateBookingOrThrow,
} from '../../src/modules/booking/booking.repository.js';
import { casUpdatePaymentOrder } from '../../src/modules/payment/payment.repository.js';
import { ConflictError, ERROR_CODES } from '../../src/shared/errors.js';

describe('Compare-And-Swap (CAS) conflict handling', () => {
  it('increments version and matches expected booking status/version', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const fakeTx = { booking: { updateMany } } as unknown as Prisma.TransactionClient;

    const ok = await casUpdateBooking(fakeTx, {
      bookingId: 'b-1',
      expectedVersion: 2,
      expectedStatuses: [BookingStatus.PAYMENT_PENDING],
      data: { status: BookingStatus.CONFIRMED },
    });

    expect(ok).toBe(true);
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: 'b-1',
        version: 2,
        status: { in: [BookingStatus.PAYMENT_PENDING] },
      },
      data: {
        status: BookingStatus.CONFIRMED,
        version: { increment: 1 },
      },
    });
  });

  it('throws ConflictError(STALE_STATE) when concurrent modification causes CAS count 0', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });
    const fakeTx = { booking: { updateMany } } as unknown as Prisma.TransactionClient;

    await expect(
      casUpdateBookingOrThrow(fakeTx, {
        bookingId: 'b-2',
        expectedVersion: 1,
        expectedStatuses: [BookingStatus.PAYMENT_PENDING],
        data: { status: BookingStatus.CANCELLED },
      }),
    ).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof ConflictError &&
        err.statusCode === 409 &&
        err.code === ERROR_CODES.STALE_STATE
      );
    });
  });

  it('enforces expected status and version on paymentOrder CAS transitions', async () => {
    const updateMany = vi.fn().mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    const fakeTx = { paymentOrder: { updateMany } } as unknown as Prisma.TransactionClient;

    const first = await casUpdatePaymentOrder(fakeTx, {
      id: 'po-1',
      expectedStatus: PaymentOrderStatus.CREATED,
      expectedVersion: 0,
      data: { status: PaymentOrderStatus.CAPTURED },
    });
    const second = await casUpdatePaymentOrder(fakeTx, {
      id: 'po-1',
      expectedStatus: PaymentOrderStatus.CREATED,
      expectedVersion: 0,
      data: { status: PaymentOrderStatus.CAPTURED },
    });

    expect(first).toBe(true);
    expect(second).toBe(false);
  });
});
