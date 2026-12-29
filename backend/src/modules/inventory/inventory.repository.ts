import { prisma } from '../../db/prisma.js';
import type { Prisma, SeatStatus, SeatType } from '../../generated/prisma/client.js';
import { ConflictError, ERROR_CODES } from '../../shared/errors.js';

export type DbClient = Prisma.TransactionClient | typeof prisma;

export interface AggregateCounts {
  available: number;
  locked: number;
  booked: number;
}

export interface LockedSeatRow {
  id: string;
  seatId: string;
  seatNumber: number;
  seatType: SeatType;
  price: Prisma.Decimal;
  status: SeatStatus;
  lockedBy: string | null;
}

/**
 * Pure half-open segment overlap check for intervals [aFrom, aTo) and [bFrom, bTo).
 * Adjacent segments such as [1, 3) and [3, 5) do NOT overlap.
 */
export function doSegmentsOverlap(aFrom: number, aTo: number, bFrom: number, bTo: number): boolean {
  return aFrom < bTo && bFrom < aTo;
}

/**
 * Extracts a PostgreSQL SQLSTATE code from raw `pg` errors or Prisma 7 adapter-wrapped errors.
 */
export function getPgErrorCode(err: unknown): string | null {
  if (typeof err !== 'object' || err === null) {
    return null;
  }

  const record = err as Record<string, unknown>;
  if (typeof record['code'] === 'string' && /^[0-9A-Z]{5}$/.test(record['code'])) {
    return record['code'];
  }

  const meta = record['meta'];
  if (typeof meta === 'object' && meta !== null) {
    const metaRec = meta as Record<string, unknown>;
    if (typeof metaRec['code'] === 'string' && /^[0-9A-Z]{5}$/.test(metaRec['code'])) {
      return metaRec['code'];
    }
    const driverErr = metaRec['driverAdapterError'];
    if (typeof driverErr === 'object' && driverErr !== null) {
      const driverCause = (driverErr as Record<string, unknown>)['cause'];
      if (typeof driverCause === 'object' && driverCause !== null) {
        const originalCode = (driverCause as Record<string, unknown>)['originalCode'];
        if (typeof originalCode === 'string' && /^[0-9A-Z]{5}$/.test(originalCode)) {
          return originalCode;
        }
      }
    }
  }

  if (record['cause']) {
    return getPgErrorCode(record['cause']);
  }

  return null;
}

export function mapPgLockError(err: unknown): never {
  const code = getPgErrorCode(err);
  if (code === '55P03') {
    throw new ConflictError(
      'One or more seats are currently being modified by another request. Please try again.',
      ERROR_CODES.SEATS_LOCKED,
    );
  }
  if (code === '23P01') {
    throw new ConflictError(
      'One or more seats are already locked or booked for an overlapping segment.',
      ERROR_CODES.SEATS_UNAVAILABLE,
    );
  }
  throw err;
}

export async function findScheduleInventory(scheduleId: string, db: DbClient = prisma) {
  return db.scheduleInventory.findUnique({ where: { scheduleId } });
}

export async function findSeatInventories(
  scheduleId: string,
  filters: { seatType?: SeatType; status?: SeatStatus },
  db: DbClient = prisma,
) {
  const where: Prisma.SeatInventoryWhereInput = { scheduleId };
  if (filters.seatType) {
    where.seatType = filters.seatType;
  }
  if (filters.status) {
    where.status = filters.status;
  }

  return db.seatInventory.findMany({
    where,
    orderBy: { seatNumber: 'asc' },
    select: {
      seatId: true,
      seatNumber: true,
      seatType: true,
      price: true,
      status: true,
      lockedBy: true,
      lockExpiresAt: true,
      bookingId: true,
    },
  });
}

export async function findActiveSegmentLocks(scheduleId: string, db: DbClient = prisma) {
  return db.seatSegmentLock.findMany({
    where: {
      scheduleId,
      OR: [
        { status: 'BOOKED' },
        {
          status: 'LOCKED',
          OR: [{ lockExpiresAt: null }, { lockExpiresAt: { gt: new Date() } }],
        },
      ],
    },
    select: {
      seatId: true,
      fromSeq: true,
      toSeq: true,
      status: true,
      lockExpiresAt: true,
    },
  });
}

export async function findRouteStopsBySchedule(scheduleId: string, db: DbClient = prisma) {
  return db.routeStop.findMany({
    where: { scheduleId },
    orderBy: { sequenceNumber: 'asc' },
  });
}

export async function lockSeatInventoryRowsNoWait(
  tx: Prisma.TransactionClient,
  scheduleId: string,
  sortedSeatIds: string[],
): Promise<LockedSeatRow[]> {
  try {
    return await tx.$queryRaw<LockedSeatRow[]>`
      SELECT "id", "seatId", "seatNumber", "seatType", "price", "status", "lockedBy"
      FROM "seat_inventories"
      WHERE "scheduleId" = ${scheduleId}
        AND "seatId" = ANY(${sortedSeatIds}::text[])
      ORDER BY "seatId" ASC
      FOR UPDATE NOWAIT
    `;
  } catch (err) {
    mapPgLockError(err);
  }
}

export async function deleteExpiredSegmentLocksForSeats(
  tx: Prisma.TransactionClient,
  scheduleId: string,
  sortedSeatIds: string[],
): Promise<number> {
  return tx.$executeRaw`
    DELETE FROM "seat_segment_locks"
    WHERE "scheduleId" = ${scheduleId}
      AND "seatId" = ANY(${sortedSeatIds}::text[])
      AND "status" = 'LOCKED'::"SeatStatus"
      AND "lockExpiresAt" IS NOT NULL
      AND "lockExpiresAt" <= NOW()
  `;
}

export async function findOverlappingActiveLocksNoWait(
  tx: Prisma.TransactionClient,
  scheduleId: string,
  sortedSeatIds: string[],
  fromSeq: number,
  toSeq: number,
): Promise<Array<{ seatId: string }>> {
  try {
    return await tx.$queryRaw<Array<{ seatId: string }>>`
      SELECT "seatId"
      FROM "seat_segment_locks"
      WHERE "scheduleId" = ${scheduleId}
        AND "seatId" = ANY(${sortedSeatIds}::text[])
        AND "status" IN ('LOCKED'::"SeatStatus", 'BOOKED'::"SeatStatus")
        AND "fromSeq" < ${toSeq}
        AND "toSeq" > ${fromSeq}
      FOR UPDATE NOWAIT
    `;
  } catch (err) {
    mapPgLockError(err);
  }
}

export async function insertSegmentLocks(
  tx: Prisma.TransactionClient,
  params: {
    scheduleId: string;
    seatIds: string[];
    fromSeq: number;
    toSeq: number;
    lockedBy: string;
    lockExpiresAt: Date;
    bookingId?: string;
  },
): Promise<void> {
  try {
    const now = new Date();
    await tx.seatSegmentLock.createMany({
      data: params.seatIds.map((seatId) => ({
        scheduleId: params.scheduleId,
        seatId,
        fromSeq: params.fromSeq,
        toSeq: params.toSeq,
        status: 'LOCKED',
        lockedBy: params.lockedBy,
        lockedAt: now,
        lockExpiresAt: params.lockExpiresAt,
        bookingId: params.bookingId ?? null,
      })),
    });
  } catch (err) {
    mapPgLockError(err);
  }
}

export async function confirmActiveSegmentLocks(
  tx: Prisma.TransactionClient,
  params: {
    scheduleId: string;
    sortedSeatIds: string[];
    userId: string;
    bookingId: string;
    fromSeq: number;
    toSeq: number;
  },
): Promise<number> {
  return tx.$executeRaw`
    UPDATE "seat_segment_locks"
    SET "status" = 'BOOKED'::"SeatStatus",
        "bookingId" = ${params.bookingId},
        "lockExpiresAt" = NULL,
        "version" = "version" + 1,
        "updatedAt" = NOW()
    WHERE "scheduleId" = ${params.scheduleId}
      AND "seatId" = ANY(${params.sortedSeatIds}::text[])
      AND "lockedBy" = ${params.userId}
      AND "fromSeq" = ${params.fromSeq}
      AND "toSeq" = ${params.toSeq}
      AND "status" = 'LOCKED'::"SeatStatus"
      AND "lockExpiresAt" IS NOT NULL
      AND "lockExpiresAt" > NOW()
  `;
}

export async function deleteSegmentLocksForBooking(
  tx: Prisma.TransactionClient,
  scheduleId: string,
  bookingId: string,
): Promise<string[]> {
  const rows = await tx.seatSegmentLock.findMany({
    where: { scheduleId, bookingId },
    select: { seatId: true },
  });

  if (rows.length === 0) {
    return [];
  }

  await tx.seatSegmentLock.deleteMany({
    where: { scheduleId, bookingId },
  });

  return [...new Set(rows.map((r) => r.seatId))].sort();
}

export async function attachBookingToSegmentLocks(
  tx: Prisma.TransactionClient,
  params: {
    scheduleId: string;
    sortedSeatIds: string[];
    userId: string;
    fromSeq: number;
    toSeq: number;
    bookingId: string;
  },
): Promise<void> {
  await tx.seatSegmentLock.updateMany({
    where: {
      scheduleId: params.scheduleId,
      seatId: { in: params.sortedSeatIds },
      lockedBy: params.userId,
      fromSeq: params.fromSeq,
      toSeq: params.toSeq,
      status: 'LOCKED',
    },
    data: {
      bookingId: params.bookingId,
      version: { increment: 1 },
    },
  });
}

/**
 * Recomputes `seat_inventories` summary status for each seat strictly from its
 * active (BOOKED or unexpired LOCKED) `seat_segment_locks` rows.
 */
export async function recomputeSegmentSeatStatuses(
  tx: Prisma.TransactionClient,
  scheduleId: string,
  sortedSeatIds: string[],
): Promise<void> {
  for (const seatId of sortedSeatIds) {
    const activeLocks = await tx.seatSegmentLock.findMany({
      where: {
        scheduleId,
        seatId,
        OR: [
          { status: 'BOOKED' },
          {
            status: 'LOCKED',
            OR: [{ lockExpiresAt: null }, { lockExpiresAt: { gt: new Date() } }],
          },
        ],
      },
      select: { status: true, lockedBy: true, lockExpiresAt: true, bookingId: true },
    });

    let newStatus: SeatStatus;
    if (activeLocks.length === 0) {
      newStatus = 'AVAILABLE';
    } else if (activeLocks.some((l) => l.status === 'LOCKED')) {
      newStatus = 'LOCKED';
    } else {
      newStatus = 'BOOKED';
    }

    const sampleLock = activeLocks.find((l) => l.status === 'LOCKED') ?? activeLocks[0];

    await tx.$executeRaw`
      UPDATE "seat_inventories"
      SET "status" = ${newStatus}::"SeatStatus",
          "lockedBy" = CASE WHEN ${newStatus} = 'AVAILABLE' THEN NULL ELSE COALESCE(${sampleLock?.lockedBy ?? null}, "lockedBy") END,
          "lockedAt" = CASE WHEN ${newStatus} = 'AVAILABLE' THEN NULL ELSE COALESCE("lockedAt", NOW()) END,
          "lockExpiresAt" = CASE WHEN ${newStatus} = 'LOCKED' THEN ${sampleLock?.lockExpiresAt ?? null}::timestamp ELSE NULL END,
          "bookingId" = CASE WHEN ${newStatus} = 'AVAILABLE' THEN NULL ELSE COALESCE(${sampleLock?.bookingId ?? null}, "bookingId") END,
          "version" = "version" + 1,
          "updatedAt" = NOW()
      WHERE "scheduleId" = ${scheduleId}
        AND "seatId" = ${seatId}
        AND "status" <> 'CANCELLED'::"SeatStatus"
    `;
  }
}

/**
 * Recounts `schedule_inventories` aggregate columns from `seat_inventories` rows
 * so counters never drift from arithmetic increments/decrements.
 */
export async function recountScheduleAggregates(
  tx: Prisma.TransactionClient,
  scheduleId: string,
): Promise<AggregateCounts> {
  const rows = await tx.$queryRaw<AggregateCounts[]>`
    SELECT
      COUNT(*) FILTER (WHERE "status" = 'AVAILABLE'::"SeatStatus")::int AS "available",
      COUNT(*) FILTER (WHERE "status" = 'LOCKED'::"SeatStatus")::int AS "locked",
      COUNT(*) FILTER (WHERE "status" = 'BOOKED'::"SeatStatus")::int AS "booked"
    FROM "seat_inventories"
    WHERE "scheduleId" = ${scheduleId}
  `;

  const counts = rows[0] ?? { available: 0, locked: 0, booked: 0 };

  await tx.$executeRaw`
    UPDATE "schedule_inventories"
    SET "available" = ${counts.available},
        "locked" = ${counts.locked},
        "booked" = ${counts.booked},
        "version" = "version" + 1,
        "updatedAt" = NOW()
    WHERE "scheduleId" = ${scheduleId}
  `;

  return counts;
}
