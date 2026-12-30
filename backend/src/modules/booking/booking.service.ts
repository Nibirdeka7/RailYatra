import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../db/prisma.js';
import { BookingStatus, IdempotencyStatus, type Prisma } from '../../generated/prisma/client.js';
import {
  BadRequestError,
  ConflictError,
  ERROR_CODES,
  NotFoundError,
} from '../../shared/errors.js';
import * as inventoryService from '../inventory/inventory.service.js';
import * as paymentRepo from '../payment/payment.repository.js';
import * as paymentService from '../payment/payment.service.js';
import * as bookingRepo from './booking.repository.js';
import type {
  BookingPayloadInput,
  CreateBookingInput,
  ListBookingsQuery,
} from './booking.schemas.js';
import {
  computeCanonicalBookingHash,
  computeTotalFare,
  CONFIRMATION_TTL_SECONDS,
  generatePnr,
  suggestSeniorBerths,
} from './booking.utils.js';
import { bookingEvents } from './bookingEvents.js';

function isScheduleInFuture(departureDate: Date): boolean {
  const todayUtc = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
  return departureDate.getTime() >= todayUtc.getTime();
}

async function resolveSegmentStops(scheduleId: string, fromStationId: string, toStationId: string) {
  const stops = await inventoryService.getRouteStops(scheduleId);
  const fromStop = stops.find((s) => s.stationId === fromStationId);
  const toStop = stops.find((s) => s.stationId === toStationId);

  if (!fromStop || !toStop) {
    throw new BadRequestError(
      'Selected origin or destination station is not on this schedule route',
      ERROR_CODES.VALIDATION_ERROR,
    );
  }
  if (fromStop.sequenceNumber >= toStop.sequenceNumber) {
    throw new BadRequestError(
      'Origin station must precede destination station on the route',
      ERROR_CODES.VALIDATION_ERROR,
    );
  }

  return { fromStop, toStop };
}

export async function previewBooking(userId: string, input: BookingPayloadInput) {
  const availability = await inventoryService.getAvailability(input.scheduleId);
  if (availability.status !== 'ACTIVE') {
    throw new BadRequestError('Schedule is not active', ERROR_CODES.STALE_STATE);
  }
  if (!isScheduleInFuture(new Date(`${availability.departureDate}T00:00:00.000Z`))) {
    throw new BadRequestError('Cannot book a train that has already departed', ERROR_CODES.STALE_STATE);
  }

  const { fromStop, toStop } = await resolveSegmentStops(
    input.scheduleId,
    input.fromStationId,
    input.toStationId,
  );

  const seatData = await inventoryService.getSeats(input.scheduleId, {
    fromSeq: fromStop.sequenceNumber,
    toSeq: toStop.sequenceNumber,
  });

  const seatMap = new Map(seatData.seats.map((s) => [s.seatId, s]));
  const selectedSeats = input.seatIds.map((seatId) => {
    const seat = seatMap.get(seatId);
    if (!seat) {
      throw new NotFoundError(`Seat ${seatId} not found in schedule`, ERROR_CODES.NOT_FOUND);
    }
    const status = 'segmentStatus' in seat ? seat.segmentStatus : seat.status;
    if (status !== 'AVAILABLE') {
      throw new ConflictError(
        `Seat #${seat.seatNumber} is not available for this segment`,
        ERROR_CODES.SEATS_UNAVAILABLE,
      );
    }
    return seat;
  });

  const totalAmount = computeTotalFare(selectedSeats.map((s) => s.price));
  const seniorBerthSuggestions = suggestSeniorBerths(seatData.seats, input.passengers);

  const payloadHash = computeCanonicalBookingHash({
    userId,
    scheduleId: input.scheduleId,
    fromStationId: input.fromStationId,
    toStationId: input.toStationId,
    seatIds: input.seatIds,
    passengers: input.passengers,
  });

  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_SECONDS * 1000);
  const summary = {
    scheduleId: input.scheduleId,
    trainId: availability.trainId,
    trainNumber: availability.trainNumber,
    trainName: availability.trainName,
    departureDate: availability.departureDate,
    fromStation: {
      stationId: fromStop.stationId,
      name: fromStop.stationName,
      code: fromStop.stationCode,
      sequenceNumber: fromStop.sequenceNumber,
    },
    toStation: {
      stationId: toStop.stationId,
      name: toStop.stationName,
      code: toStop.stationCode,
      sequenceNumber: toStop.sequenceNumber,
    },
  };

  const seatSummary = selectedSeats.map((s, idx) => ({
    seatId: s.seatId,
    seatNumber: s.seatNumber,
    seatType: s.seatType,
    price: s.price,
    passengerName: input.passengers[idx]?.name ?? '',
  }));

  const previewJson = {
    summary,
    totalAmount: totalAmount.toString(),
    currency: 'INR',
    seats: seatSummary,
    passengers: input.passengers,
    seniorBerthSuggestions,
  };

  const confirmation = await bookingRepo.createBookingConfirmation({
    userId,
    payloadHash,
    previewJson: previewJson as unknown as Prisma.InputJsonValue,
    expiresAt,
  });

  return {
    confirmationId: confirmation.id,
    expiresAt: confirmation.expiresAt,
    summary,
    totalAmount: totalAmount.toString(),
    currency: 'INR',
    seats: seatSummary,
    passengers: input.passengers,
    seniorBerthSuggestions,
  };
}

export interface CreateBookingOptions {
  requireConfirmation?: boolean;
  correlationId?: string;
}

export async function createBooking(
  userId: string,
  input: CreateBookingInput,
  options: CreateBookingOptions = {},
) {
  if (options.requireConfirmation && !input.confirmationId) {
    throw new BadRequestError(
      'confirmationId from preview_booking is required before creating a booking',
      ERROR_CODES.CONFIRMATION_INVALID,
    );
  }

  // Validate and atomically consume confirmation handle when provided
  if (input.confirmationId) {
    const payloadHash = computeCanonicalBookingHash({
      userId,
      scheduleId: input.scheduleId,
      fromStationId: input.fromStationId,
      toStationId: input.toStationId,
      seatIds: input.seatIds,
      passengers: input.passengers,
    });

    const existingConfirmation = await bookingRepo.findBookingConfirmationById(input.confirmationId);
    if (!existingConfirmation || existingConfirmation.userId !== userId) {
      throw new BadRequestError('Invalid confirmationId', ERROR_CODES.CONFIRMATION_INVALID);
    }
    if (existingConfirmation.usedAt !== null) {
      throw new ConflictError('Confirmation handle has already been used', ERROR_CODES.CONFIRMATION_INVALID);
    }
    if (existingConfirmation.expiresAt.getTime() <= Date.now()) {
      throw new ConflictError('Confirmation handle has expired. Run preview again.', ERROR_CODES.CONFIRMATION_EXPIRED);
    }
    if (existingConfirmation.payloadHash !== payloadHash) {
      throw new BadRequestError(
        'Booking payload does not match the previewed confirmation',
        ERROR_CODES.CONFIRMATION_INVALID,
      );
    }

    const claimedConfirmation = await bookingRepo.claimBookingConfirmation({
      id: input.confirmationId,
      userId,
      payloadHash,
    });
    if (!claimedConfirmation) {
      throw new ConflictError(
        'Confirmation handle was already used or expired',
        ERROR_CODES.CONFIRMATION_INVALID,
      );
    }
  }

  // Atomically claim idempotency record before acquiring DB seat locks
  const idempKey = `booking:${input.idempotencyKey}`;
  const claim = await paymentRepo.claimIdempotencyKey(idempKey);
  if (!claim.claimed) {
    if (claim.record.status === IdempotencyStatus.COMPLETED && claim.record.response) {
      return claim.record.response;
    }
    throw new ConflictError(
      'A booking request with this idempotencyKey is already in progress or failed',
      ERROR_CODES.STALE_STATE,
    );
  }

  let createdBooking: {
    id: string;
    pnr: string;
    scheduleId: string;
    trainName: string;
    trainNumber: string;
    departureDate: Date;
    totalAmount: Prisma.Decimal;
    lockExpiresAt: Date | null;
    status: BookingStatus;
    seats: Array<{ seatId: string; seatNumber: number; seatType: string; price: Prisma.Decimal }>;
    passengers: Array<{ name: string; age: number; gender: string; seatId: string | null }>;
  } | null = null;

  try {
    const availability = await inventoryService.getAvailability(input.scheduleId);
    if (availability.status !== 'ACTIVE') {
      throw new BadRequestError('Schedule is not active', ERROR_CODES.STALE_STATE);
    }
    if (!isScheduleInFuture(new Date(`${availability.departureDate}T00:00:00.000Z`))) {
      throw new BadRequestError('Cannot book a train that has already departed', ERROR_CODES.STALE_STATE);
    }

    const { fromStop, toStop } = await resolveSegmentStops(
      input.scheduleId,
      input.fromStationId,
      input.toStationId,
    );

    const ttlSeconds = env.BOOKING_TTL_SECONDS;
    const departureDate = new Date(`${availability.departureDate}T00:00:00.000Z`);

    // Tx 1: Fast atomic DB transaction to lock seats + create booking
    const booking = await prisma.$transaction(async (tx) => {
      const holdResult = await inventoryService.holdSeats(tx, {
        scheduleId: input.scheduleId,
        seatIds: input.seatIds,
        userId,
        ttlSeconds,
        fromSeq: fromStop.sequenceNumber,
        toSeq: toStop.sequenceNumber,
      });

      const heldSeatMap = new Map(holdResult.lockedSeats.map((s) => [s.seatId, s]));
      const orderedSeats = input.seatIds.map((seatId) => heldSeatMap.get(seatId)!);
      const totalAmount = computeTotalFare(orderedSeats.map((s) => s.price));

      const record = await bookingRepo.createBookingRecord(
        {
          pnr: generatePnr(),
          userId,
          scheduleId: input.scheduleId,
          trainId: availability.trainId,
          trainNumber: availability.trainNumber,
          trainName: availability.trainName,
          departureDate,
          totalAmount,
          seatCount: orderedSeats.length,
          fromStationId: input.fromStationId,
          toStationId: input.toStationId,
          fromSeq: fromStop.sequenceNumber,
          toSeq: toStop.sequenceNumber,
          idempotencyKey: input.idempotencyKey,
          lockExpiresAt: holdResult.lockExpiresAt,
          seats: orderedSeats.map((seat) => ({
            seatId: seat.seatId,
            seatNumber: seat.seatNumber,
            seatType: seat.seatType,
            price: seat.price,
          })),
          passengers: input.passengers.map((p, index) => ({
            name: p.name,
            age: p.age,
            gender: p.gender,
            seatId: input.seatIds[index] ?? null,
          })),
        },
        tx,
      );

      await inventoryService.attachBookingIdToLocks(tx, {
        scheduleId: input.scheduleId,
        seatIds: input.seatIds,
        userId,
        fromSeq: fromStop.sequenceNumber,
        toSeq: toStop.sequenceNumber,
        bookingId: record.id,
      });

      return record;
    }, { maxWait: 10_000, timeout: 20_000 });

    createdBooking = booking;

    // Outside Tx 1: call payment gateway (never hold DB row locks across external HTTP calls)
    const userRecord = await prisma.user.findUnique({
      where: { id: userId },
      select: { firstName: true, lastName: true, email: true },
    });

    const expireAt = booking.lockExpiresAt ?? new Date(Date.now() + ttlSeconds * 1000);
    const paymentOrder = await paymentService.createOrderAndLink({
      bookingId: booking.id,
      amount: booking.totalAmount,
      userId,
      idempotencyKey: `${input.idempotencyKey}-payment`,
      expireAt,
      description: `Rail Yatra ticket ${booking.pnr} (${booking.trainNumber})`,
      ...(userRecord
        ? {
            customer: {
              name: `${userRecord.firstName} ${userRecord.lastName}`.trim(),
              email: userRecord.email,
            },
          }
        : {}),
    });

    await bookingRepo.attachPaymentOrderToBooking(booking.id, paymentOrder.paymentOrderId);

    const response = {
      bookingId: booking.id,
      pnr: booking.pnr,
      status: booking.status,
      totalAmount: booking.totalAmount.toString(),
      currency: 'INR',
      lockExpiresAt: expireAt.toISOString(),
      seats: booking.seats.map((s) => ({
        seatId: s.seatId,
        seatNumber: s.seatNumber,
        seatType: s.seatType,
        price: s.price.toString(),
      })),
      passengers: booking.passengers.map((p) => ({
        name: p.name,
        age: p.age,
        gender: p.gender,
        seatId: p.seatId,
      })),
      paymentOrder,
    };

    await paymentRepo.completeIdempotencyKey(idempKey, response as unknown as Prisma.InputJsonValue);

    await bookingEvents.publish({
      bookingId: booking.id,
      userId,
      status: booking.status,
      pnr: booking.pnr,
      timestamp: new Date().toISOString(),
    });

    logger.info(
      { bookingId: booking.id, pnr: booking.pnr, userId, correlationId: options.correlationId },
      'booking created and payment link issued',
    );

    return response;
  } catch (err) {
    // Cleanup tx if booking was already created before payment gateway failed
    if (createdBooking) {
      const bookingToFail = createdBooking;
      const reason = err instanceof Error ? err.message : 'booking_creation_failed';
      try {
        await prisma.$transaction(async (tx) => {
          await tx.booking.updateMany({
            where: { id: bookingToFail.id, status: BookingStatus.PAYMENT_PENDING },
            data: {
              status: BookingStatus.FAILED,
              failureReason: reason,
              lockExpiresAt: null,
              version: { increment: 1 },
            },
          });

          await inventoryService.releaseSeats(tx, {
            scheduleId: bookingToFail.scheduleId,
            bookingId: bookingToFail.id,
            seatIds: bookingToFail.seats.map((s) => s.seatId),
          });
        }, { maxWait: 10_000, timeout: 20_000 });
      } catch (cleanupErr) {
        logger.error(
          {
            bookingId: bookingToFail.id,
            err: cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr),
          },
          'failed to clean up booking after payment gateway error',
        );
      }
    }

    await paymentRepo.failIdempotencyKey(idempKey, {
      error: err instanceof Error ? err.message : String(err),
    });

    throw err;
  }
}

export async function cancelBooking(bookingId: string, userId: string, correlationId?: string) {
  const existing = await bookingRepo.findBookingById(bookingId);
  if (!existing || existing.userId !== userId) {
    throw new NotFoundError('Booking not found', ERROR_CODES.BOOKING_NOT_FOUND);
  }

  if (
    existing.status === BookingStatus.CANCELLED ||
    existing.status === BookingStatus.CANCELLING ||
    existing.status === BookingStatus.FAILED ||
    existing.status === BookingStatus.EXPIRED
  ) {
    throw new ConflictError(
      `Booking is already ${existing.status}`,
      ERROR_CODES.BOOKING_INVALID_STATE,
    );
  }

  const wasConfirmed = existing.status === BookingStatus.CONFIRMED;
  let refundQueued = false;

  await prisma.$transaction(async (tx) => {
    await bookingRepo.casUpdateBookingOrThrow(tx, {
      bookingId: existing.id,
      expectedVersion: existing.version,
      expectedStatuses: [BookingStatus.PAYMENT_PENDING, BookingStatus.CONFIRMED],
      data: {
        status: BookingStatus.CANCELLED,
        failureReason: 'user_cancelled',
        lockExpiresAt: null,
      },
    });

    await inventoryService.releaseSeats(tx, {
      scheduleId: existing.scheduleId,
      bookingId: existing.id,
      seatIds: existing.seats.map((s) => s.seatId),
    });

    if (wasConfirmed && existing.paymentOrderId) {
      await bookingRepo.enqueueJob(
        {
          type: 'ISSUE_REFUND',
          payload: {
            bookingId: existing.id,
            pnr: existing.pnr,
            paymentOrderId: existing.paymentOrderId,
            amount: existing.totalAmount.toString(),
            currency: 'INR',
            reason: 'user_cancelled',
            idempotencyKey: `${existing.id}-user-cancel-refund`,
          },
          ...(correlationId ? { correlationId } : {}),
        },
        tx,
      );
      refundQueued = true;
    }

    await bookingRepo.enqueueJob(
      {
        type: 'SEND_BOOKING_EMAIL',
        payload: {
          event: 'BOOKING_CANCELLED',
          bookingId: existing.id,
          pnr: existing.pnr,
          email: existing.user.email,
          firstName: existing.user.firstName,
          reason: 'user_cancelled',
          refundAmount: refundQueued ? existing.totalAmount.toString() : '0',
        },
        ...(correlationId ? { correlationId } : {}),
      },
      tx,
    );
  }, { maxWait: 10_000, timeout: 20_000 });

  await bookingEvents.publish({
    bookingId: existing.id,
    userId,
    status: BookingStatus.CANCELLED,
    pnr: existing.pnr,
    reason: 'user_cancelled',
    timestamp: new Date().toISOString(),
  });

  return {
    bookingId: existing.id,
    pnr: existing.pnr,
    status: BookingStatus.CANCELLED,
    refundQueued,
  };
}

export async function getBooking(bookingId: string, userId: string) {
  const booking = await bookingRepo.findBookingById(bookingId);
  if (!booking || booking.userId !== userId) {
    throw new NotFoundError('Booking not found', ERROR_CODES.BOOKING_NOT_FOUND);
  }

  const latestOrder = booking.paymentOrders[0] ?? null;
  const lockExpiresInSeconds =
    booking.status === BookingStatus.PAYMENT_PENDING && booking.lockExpiresAt
      ? Math.max(0, Math.floor((booking.lockExpiresAt.getTime() - Date.now()) / 1000))
      : null;

  return {
    id: booking.id,
    pnr: booking.pnr,
    status: booking.status,
    scheduleId: booking.scheduleId,
    trainId: booking.trainId,
    trainNumber: booking.trainNumber,
    trainName: booking.trainName,
    departureDate: booking.departureDate.toISOString().slice(0, 10),
    totalAmount: booking.totalAmount.toString(),
    seatCount: booking.seatCount,
    fromStation: booking.fromStation,
    toStation: booking.toStation,
    fromSeq: booking.fromSeq,
    toSeq: booking.toSeq,
    paymentOrderId: booking.paymentOrderId,
    paymentOrder: latestOrder
      ? {
          id: latestOrder.id,
          status: latestOrder.status,
          gatewayProvider: latestOrder.gatewayProvider,
          keyId:
            latestOrder.gatewayProvider === 'razorpay' ? (env.RAZORPAY_KEY_ID ?? null) : null,
          gatewayOrderId: latestOrder.gatewayOrderId,
          gatewayPaymentId: latestOrder.gatewayPaymentId,
          gatewayPaymentLinkId: latestOrder.gatewayPaymentLinkId,
          gatewayPaymentLinkUrl: latestOrder.gatewayPaymentLinkUrl,
          amount: latestOrder.amount.toString(),
          currency: latestOrder.currency,
          refunds: latestOrder.refunds.map((r) => ({
            id: r.id,
            status: r.status,
            amount: r.amount.toString(),
            reason: r.reason,
            gatewayRefundId: r.gatewayRefundId,
            createdAt: r.createdAt,
            updatedAt: r.updatedAt,
          })),
        }
      : null,
    lockExpiresAt: booking.lockExpiresAt,
    lockExpiresInSeconds,
    failureReason: booking.failureReason,
    seats: booking.seats.map((s) => ({
      seatId: s.seatId,
      seatNumber: s.seatNumber,
      seatType: s.seatType,
      price: s.price.toString(),
    })),
    passengers: booking.passengers.map((p) => ({
      id: p.id,
      name: p.name,
      age: p.age,
      gender: p.gender,
      seatId: p.seatId,
    })),
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
  };
}

export async function listUserBookings(userId: string, query: ListBookingsQuery) {
  const result = await bookingRepo.listUserBookings(userId, {
    ...(query.status ? { status: query.status } : {}),
    page: query.page,
    limit: query.limit,
  });

  return {
    bookings: result.bookings.map((b) => ({
      id: b.id,
      pnr: b.pnr,
      status: b.status,
      scheduleId: b.scheduleId,
      trainNumber: b.trainNumber,
      trainName: b.trainName,
      departureDate: b.departureDate.toISOString().slice(0, 10),
      totalAmount: b.totalAmount.toString(),
      seatCount: b.seatCount,
      fromStation: b.fromStation,
      toStation: b.toStation,
      fromSeq: b.fromSeq,
      toSeq: b.toSeq,
      seats: b.seats.map((s) => ({
        seatId: s.seatId,
        seatNumber: s.seatNumber,
        seatType: s.seatType,
        price: s.price.toString(),
      })),
      passengers: b.passengers.map((p) => ({
        name: p.name,
        age: p.age,
        gender: p.gender,
      })),
      createdAt: b.createdAt,
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total: result.total,
      totalPages: Math.ceil(result.total / query.limit),
    },
  };
}
