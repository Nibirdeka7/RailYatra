import type { Prisma } from '../../generated/prisma/client.js';
import {
  BadRequestError,
  ConflictError,
  ERROR_CODES,
  NotFoundError,
} from '../../shared/errors.js';
import * as inventoryRepo from './inventory.repository.js';
import type { GetSeatsQuery } from './inventory.schemas.js';

export type SegmentSeatStatus = 'AVAILABLE' | 'UNAVAILABLE';

export async function getAvailability(scheduleId: string) {
  const schedule = await inventoryRepo.findScheduleInventory(scheduleId);
  if (!schedule) {
    throw new NotFoundError('Schedule not found in inventory', ERROR_CODES.NOT_FOUND);
  }

  return {
    scheduleId: schedule.scheduleId,
    trainId: schedule.trainId,
    trainNumber: schedule.trainNumber,
    trainName: schedule.trainName,
    departureDate: schedule.departureDate.toISOString().slice(0, 10),
    status: schedule.status,
    totalSeats: schedule.totalSeats,
    available: schedule.available,
    locked: schedule.locked,
    booked: schedule.booked,
  };
}

export async function getSeats(scheduleId: string, filters: GetSeatsQuery) {
  const schedule = await inventoryRepo.findScheduleInventory(scheduleId);
  if (!schedule) {
    throw new NotFoundError('Schedule not found in inventory', ERROR_CODES.NOT_FOUND);
  }

  const rawSeats = await inventoryRepo.findSeatInventories(scheduleId, {
    ...(filters.seatType ? { seatType: filters.seatType } : {}),
    ...(filters.status ? { status: filters.status } : {}),
  });

  if (filters.fromSeq !== undefined && filters.toSeq !== undefined) {
    const activeLocks = await inventoryRepo.findActiveSegmentLocks(scheduleId);
    const blockedSeatIds = new Set<string>();
    const seatsWithAnyLock = new Set<string>();

    for (const lock of activeLocks) {
      seatsWithAnyLock.add(lock.seatId);
      if (inventoryRepo.doSegmentsOverlap(lock.fromSeq, lock.toSeq, filters.fromSeq, filters.toSeq)) {
        blockedSeatIds.add(lock.seatId);
      }
    }

    const nowMs = Date.now();
    const seats = rawSeats.map((seat) => {
      let segmentStatus: SegmentSeatStatus = 'AVAILABLE';
      const isWholeSeatBlocked =
        seat.status === 'CANCELLED' ||
        seat.status === 'BOOKED' ||
        (seat.status === 'LOCKED' && (!seat.lockExpiresAt || seat.lockExpiresAt.getTime() > nowMs));

      if (blockedSeatIds.has(seat.seatId)) {
        segmentStatus = 'UNAVAILABLE';
      } else if (seat.status === 'CANCELLED') {
        segmentStatus = 'UNAVAILABLE';
      } else if (isWholeSeatBlocked && !seatsWithAnyLock.has(seat.seatId)) {
        // Legacy pre-segment booking compatibility
        segmentStatus = 'UNAVAILABLE';
      }

      return {
        seatId: seat.seatId,
        seatNumber: seat.seatNumber,
        seatType: seat.seatType,
        price: seat.price.toString(),
        status: seat.status,
        lockExpiresAt: seat.lockExpiresAt,
        segmentStatus,
      };
    });

    return {
      scheduleId,
      fromSeq: filters.fromSeq,
      toSeq: filters.toSeq,
      totalSeats: schedule.totalSeats,
      seats,
    };
  }

  return {
    scheduleId,
    totalSeats: schedule.totalSeats,
    seats: rawSeats.map((seat) => ({
      seatId: seat.seatId,
      seatNumber: seat.seatNumber,
      seatType: seat.seatType,
      price: seat.price.toString(),
      status: seat.status,
      lockExpiresAt: seat.lockExpiresAt,
    })),
  };
}

export async function getRouteStops(scheduleId: string) {
  return inventoryRepo.findRouteStopsBySchedule(scheduleId);
}

export interface HoldSeatsParams {
  scheduleId: string;
  seatIds: string[];
  userId: string;
  bookingId?: string;
  ttlSeconds: number;
  fromSeq: number;
  toSeq: number;
}

export interface HoldSeatsResult {
  scheduleId: string;
  trainId: string;
  lockedSeats: Array<{
    seatId: string;
    seatNumber: number;
    seatType: Prisma.SeatInventoryGetPayload<object>['seatType'];
    price: Prisma.Decimal;
    lockExpiresAt: Date;
  }>;
  lockExpiresAt: Date;
  counts: inventoryRepo.AggregateCounts;
}

/**
 * Transactional seat hold with deadlock-safe seat sorting, `FOR UPDATE NOWAIT`
 * (PG 55P03 -> SEATS_LOCKED 409), expired lock cleanup, and GiST exclusion
 * enforcement (PG 23P01 -> SEATS_UNAVAILABLE 409).
 */
export async function holdSeats(
  tx: Prisma.TransactionClient,
  params: HoldSeatsParams,
): Promise<HoldSeatsResult> {
  if (params.seatIds.length === 0) {
    throw new BadRequestError('At least one seatId is required', ERROR_CODES.VALIDATION_ERROR);
  }
  if (params.fromSeq >= params.toSeq) {
    throw new BadRequestError('fromSeq must be less than toSeq', ERROR_CODES.VALIDATION_ERROR);
  }

  const schedule = await inventoryRepo.findScheduleInventory(params.scheduleId, tx);
  if (!schedule) {
    throw new NotFoundError('Schedule not found in inventory', ERROR_CODES.NOT_FOUND);
  }
  if (schedule.status !== 'ACTIVE') {
    throw new BadRequestError('Schedule is not active', ERROR_CODES.STALE_STATE);
  }

  const sortedSeatIds = [...new Set(params.seatIds)].sort();
  if (sortedSeatIds.length !== params.seatIds.length) {
    throw new BadRequestError('Duplicate seatIds are not allowed', ERROR_CODES.VALIDATION_ERROR);
  }

  const lockedRows = await inventoryRepo.lockSeatInventoryRowsNoWait(
    tx,
    params.scheduleId,
    sortedSeatIds,
  );

  if (lockedRows.length !== sortedSeatIds.length) {
    const found = new Set(lockedRows.map((r) => r.seatId));
    const missing = sortedSeatIds.filter((id) => !found.has(id));
    throw new NotFoundError(`Seats not found: ${missing.join(', ')}`, ERROR_CODES.NOT_FOUND);
  }

  const cancelledSeat = lockedRows.find((r) => r.status === 'CANCELLED');
  if (cancelledSeat) {
    throw new ConflictError(
      `Seat #${cancelledSeat.seatNumber} is cancelled and unavailable`,
      ERROR_CODES.SEATS_UNAVAILABLE,
    );
  }

  // Clear expired LOCKED segment rows so GiST exclusion never falsely rejects fresh holds
  await inventoryRepo.deleteExpiredSegmentLocksForSeats(tx, params.scheduleId, sortedSeatIds);

  const overlapping = await inventoryRepo.findOverlappingActiveLocksNoWait(
    tx,
    params.scheduleId,
    sortedSeatIds,
    params.fromSeq,
    params.toSeq,
  );

  if (overlapping.length > 0) {
    const blocked = [...new Set(overlapping.map((r) => r.seatId))];
    throw new ConflictError(
      `Seats already locked or booked for overlapping segment: ${blocked.join(', ')}`,
      ERROR_CODES.SEATS_UNAVAILABLE,
    );
  }

  const lockExpiresAt = new Date(Date.now() + params.ttlSeconds * 1000);

  await inventoryRepo.insertSegmentLocks(tx, {
    scheduleId: params.scheduleId,
    seatIds: sortedSeatIds,
    fromSeq: params.fromSeq,
    toSeq: params.toSeq,
    lockedBy: params.userId,
    lockExpiresAt,
    ...(params.bookingId ? { bookingId: params.bookingId } : {}),
  });

  await inventoryRepo.recomputeSegmentSeatStatuses(tx, params.scheduleId, sortedSeatIds);
  const counts = await inventoryRepo.recountScheduleAggregates(tx, params.scheduleId);

  return {
    scheduleId: params.scheduleId,
    trainId: schedule.trainId,
    lockedSeats: lockedRows.map((r) => ({
      seatId: r.seatId,
      seatNumber: r.seatNumber,
      seatType: r.seatType,
      price: r.price,
      lockExpiresAt,
    })),
    lockExpiresAt,
    counts,
  };
}

export async function attachBookingIdToLocks(
  tx: Prisma.TransactionClient,
  params: {
    scheduleId: string;
    seatIds: string[];
    userId: string;
    fromSeq: number;
    toSeq: number;
    bookingId: string;
  },
): Promise<void> {
  const sortedSeatIds = [...new Set(params.seatIds)].sort();
  await inventoryRepo.attachBookingToSegmentLocks(tx, {
    ...params,
    sortedSeatIds,
  });
}

export interface ConfirmSeatsParams {
  scheduleId: string;
  seatIds: string[];
  userId: string;
  bookingId: string;
  fromSeq: number;
  toSeq: number;
}

export interface ConfirmSeatsResult {
  confirmedCount: number;
  expectedCount: number;
  allConfirmed: boolean;
  counts: inventoryRepo.AggregateCounts;
}

/**
 * Transitions held segment locks `LOCKED -> BOOKED` strictly WHERE `"lockExpiresAt" > NOW()`.
 * Returns `confirmedCount` and `allConfirmed` so the caller can safely handle late captures.
 */
export async function confirmSeats(
  tx: Prisma.TransactionClient,
  params: ConfirmSeatsParams,
): Promise<ConfirmSeatsResult> {
  const sortedSeatIds = [...new Set(params.seatIds)].sort();

  await inventoryRepo.lockSeatInventoryRowsNoWait(tx, params.scheduleId, sortedSeatIds);

  const confirmedCount = await inventoryRepo.confirmActiveSegmentLocks(tx, {
    scheduleId: params.scheduleId,
    sortedSeatIds,
    userId: params.userId,
    bookingId: params.bookingId,
    fromSeq: params.fromSeq,
    toSeq: params.toSeq,
  });

  if (confirmedCount > 0) {
    await inventoryRepo.recomputeSegmentSeatStatuses(tx, params.scheduleId, sortedSeatIds);
  }

  const counts = await inventoryRepo.recountScheduleAggregates(tx, params.scheduleId);

  return {
    confirmedCount,
    expectedCount: sortedSeatIds.length,
    allConfirmed: confirmedCount === sortedSeatIds.length,
    counts,
  };
}

export interface ReleaseSeatsParams {
  scheduleId: string;
  bookingId: string;
  seatIds?: string[];
}

export interface ReleaseSeatsResult {
  releasedSeatIds: string[];
  counts: inventoryRepo.AggregateCounts;
}

/**
 * Deletes all segment locks associated with a booking and recalculates seat summary
 * statuses and schedule aggregates atomically inside the caller's transaction.
 */
export async function releaseSeats(
  tx: Prisma.TransactionClient,
  params: ReleaseSeatsParams,
): Promise<ReleaseSeatsResult> {
  const deletedSeatIds = await inventoryRepo.deleteSegmentLocksForBooking(
    tx,
    params.scheduleId,
    params.bookingId,
  );

  const affectedSeatIds =
    params.seatIds && params.seatIds.length > 0
      ? [...new Set([...deletedSeatIds, ...params.seatIds])].sort()
      : deletedSeatIds;

  if (affectedSeatIds.length > 0) {
    await inventoryRepo.lockSeatInventoryRowsNoWait(tx, params.scheduleId, affectedSeatIds);
    await inventoryRepo.recomputeSegmentSeatStatuses(tx, params.scheduleId, affectedSeatIds);
  }

  const counts = await inventoryRepo.recountScheduleAggregates(tx, params.scheduleId);

  return {
    releasedSeatIds: affectedSeatIds,
    counts,
  };
}
