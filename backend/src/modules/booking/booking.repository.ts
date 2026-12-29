import { prisma } from '../../db/prisma.js';
import { BookingStatus, type Prisma } from '../../generated/prisma/client.js';
import { ConflictError, ERROR_CODES } from '../../shared/errors.js';

export type DbClient = Prisma.TransactionClient | typeof prisma;

export async function findBookingById(bookingId: string, db: DbClient = prisma) {
  return db.booking.findUnique({
    where: { id: bookingId },
    include: {
      seats: { orderBy: { seatNumber: 'asc' } },
      passengers: true,
      user: { select: { id: true, firstName: true, lastName: true, email: true } },
      fromStation: { select: { id: true, name: true, code: true } },
      toStation: { select: { id: true, name: true, code: true } },
      paymentOrders: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: {
          id: true,
          status: true,
          gatewayProvider: true,
          gatewayOrderId: true,
          gatewayPaymentId: true,
          gatewayPaymentLinkId: true,
          gatewayPaymentLinkUrl: true,
          amount: true,
          currency: true,
          refunds: {
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              status: true,
              amount: true,
              reason: true,
              gatewayRefundId: true,
              createdAt: true,
              updatedAt: true,
            },
          },
        },
      },
    },
  });
}

export async function listUserBookings(
  userId: string,
  params: { status?: BookingStatus; page: number; limit: number },
  db: DbClient = prisma,
) {
  const skip = (params.page - 1) * params.limit;
  const where: Prisma.BookingWhereInput = { userId };
  if (params.status) {
    where.status = params.status;
  }

  const [bookings, total] = await Promise.all([
    db.booking.findMany({
      where,
      include: {
        seats: { orderBy: { seatNumber: 'asc' } },
        passengers: true,
        fromStation: { select: { id: true, name: true, code: true } },
        toStation: { select: { id: true, name: true, code: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: params.limit,
    }),
    db.booking.count({ where }),
  ]);

  return { bookings, total };
}

export async function createBookingConfirmation(
  data: {
    userId: string;
    payloadHash: string;
    previewJson: Prisma.InputJsonValue;
    expiresAt: Date;
  },
  db: DbClient = prisma,
) {
  return db.bookingConfirmation.create({ data });
}

export async function findBookingConfirmationById(id: string, db: DbClient = prisma) {
  return db.bookingConfirmation.findUnique({ where: { id } });
}

/**
 * Atomically marks a 5-minute confirmation handle as used ONLY when it belongs to `userId`,
 * matches `payloadHash`, has not been used, and has not expired.
 */
export async function claimBookingConfirmation(
  params: {
    id: string;
    userId: string;
    payloadHash: string;
  },
  db: DbClient = prisma,
): Promise<boolean> {
  const result = await db.bookingConfirmation.updateMany({
    where: {
      id: params.id,
      userId: params.userId,
      payloadHash: params.payloadHash,
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
    data: {
      usedAt: new Date(),
    },
  });
  return result.count === 1;
}

export async function createBookingRecord(
  data: {
    pnr: string;
    userId: string;
    scheduleId: string;
    trainId: string;
    trainNumber: string;
    trainName: string;
    departureDate: Date;
    totalAmount: Prisma.Decimal;
    seatCount: number;
    fromStationId: string;
    toStationId: string;
    fromSeq: number;
    toSeq: number;
    idempotencyKey: string;
    lockExpiresAt: Date;
    seats: Array<{
      seatId: string;
      seatNumber: number;
      seatType: Prisma.BookingSeatCreateManyBookingInput['seatType'];
      price: Prisma.Decimal;
    }>;
    passengers: Array<{
      name: string;
      age: number;
      gender: string;
      seatId: string | null;
    }>;
  },
  tx: Prisma.TransactionClient,
) {
  return tx.booking.create({
    data: {
      pnr: data.pnr,
      userId: data.userId,
      scheduleId: data.scheduleId,
      trainId: data.trainId,
      trainNumber: data.trainNumber,
      trainName: data.trainName,
      departureDate: data.departureDate,
      status: BookingStatus.PAYMENT_PENDING,
      totalAmount: data.totalAmount,
      seatCount: data.seatCount,
      fromStationId: data.fromStationId,
      toStationId: data.toStationId,
      fromSeq: data.fromSeq,
      toSeq: data.toSeq,
      idempotencyKey: data.idempotencyKey,
      lockExpiresAt: data.lockExpiresAt,
      seats: {
        create: data.seats,
      },
      passengers: {
        create: data.passengers,
      },
    },
    include: {
      seats: { orderBy: { seatNumber: 'asc' } },
      passengers: true,
    },
  });
}

export async function attachPaymentOrderToBooking(
  bookingId: string,
  paymentOrderId: string,
  db: DbClient = prisma,
) {
  return db.booking.update({
    where: { id: bookingId },
    data: {
      paymentOrderId,
      version: { increment: 1 },
    },
  });
}

/**
 * Compare-And-Swap booking state transition.
 * Returns `true` if transitioned, `false` if status or version changed concurrently.
 */
export async function casUpdateBooking(
  tx: Prisma.TransactionClient,
  params: {
    bookingId: string;
    expectedVersion: number;
    expectedStatuses: BookingStatus[];
    data: Omit<Prisma.BookingUpdateManyMutationInput, 'version'>;
  },
): Promise<boolean> {
  const result = await tx.booking.updateMany({
    where: {
      id: params.bookingId,
      version: params.expectedVersion,
      status: { in: params.expectedStatuses },
    },
    data: {
      ...params.data,
      version: { increment: 1 },
    },
  });
  return result.count === 1;
}

export async function casUpdateBookingOrThrow(
  tx: Prisma.TransactionClient,
  params: {
    bookingId: string;
    expectedVersion: number;
    expectedStatuses: BookingStatus[];
    data: Omit<Prisma.BookingUpdateManyMutationInput, 'version'>;
  },
): Promise<void> {
  const updated = await casUpdateBooking(tx, params);
  if (!updated) {
    throw new ConflictError(
      `Booking ${params.bookingId} was modified concurrently (expected version ${params.expectedVersion})`,
      ERROR_CODES.STALE_STATE,
    );
  }
}

export async function enqueueJob(
  data: {
    type: string;
    payload: Prisma.InputJsonValue;
    correlationId?: string;
  },
  db: DbClient = prisma,
) {
  return db.job.create({
    data: {
      type: data.type,
      payload: data.payload,
      ...(data.correlationId ? { correlationId: data.correlationId } : {}),
    },
  });
}
