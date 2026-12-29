import { prisma } from '../../db/prisma.js';
import {
  BookingStatus,
  PaymentOrderStatus,
  Prisma,
  ScheduleStatus,
  SeatStatus,
} from '../../generated/prisma/client.js';
import type {
  CreateRouteInput,
  CreateStationInput,
  CreateTrainInput,
  ListSchedulesQuery,
  ListStationsQuery,
} from './catalog.schemas.js';

export type DbClient = Prisma.TransactionClient | typeof prisma;

const ACTIVE_BOOKING_STATUSES: BookingStatus[] = [
  BookingStatus.PAYMENT_PENDING,
  BookingStatus.CONFIRMING,
  BookingStatus.CONFIRMED,
  BookingStatus.CANCELLING,
];

// ============================================================================
// Stations
// ============================================================================

export async function findStationByCode(code: string, db: DbClient = prisma) {
  return db.station.findUnique({ where: { code } });
}

export async function findStationByName(name: string, db: DbClient = prisma) {
  return db.station.findUnique({ where: { name } });
}

export async function findStationById(id: string, db: DbClient = prisma) {
  return db.station.findUnique({ where: { id } });
}

export async function findStationsByIds(ids: string[], db: DbClient = prisma) {
  return db.station.findMany({ where: { id: { in: ids } } });
}

export async function createStationRecord(data: CreateStationInput, db: DbClient = prisma) {
  return db.station.create({ data });
}

export async function listStations(query: ListStationsQuery, db: DbClient = prisma) {
  const skip = (query.page - 1) * query.limit;
  const where: Prisma.StationWhereInput = query.search
    ? {
        OR: [
          { code: { contains: query.search, mode: 'insensitive' } },
          { name: { contains: query.search, mode: 'insensitive' } },
          { city: { contains: query.search, mode: 'insensitive' } },
        ],
      }
    : {};

  const [stations, total] = await Promise.all([
    db.station.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { name: 'asc' },
    }),
    db.station.count({ where }),
  ]);

  return { stations, total };
}

// ============================================================================
// Trains & Routes
// ============================================================================

export async function findTrainByNumber(trainNumber: string, db: DbClient = prisma) {
  return db.train.findUnique({ where: { trainNumber } });
}

export async function findTrainByIdWithDetails(id: string, db: DbClient = prisma) {
  return db.train.findUnique({
    where: { id },
    include: {
      seats: { orderBy: { seatNumber: 'asc' } },
      route: {
        include: {
          routeStations: {
            include: { station: true },
            orderBy: { sequenceNumber: 'asc' },
          },
        },
      },
    },
  });
}

export async function listTrainsWithDetails(db: DbClient = prisma) {
  return db.train.findMany({
    include: {
      seats: { orderBy: { seatNumber: 'asc' } },
      route: {
        include: {
          routeStations: {
            include: { station: true },
            orderBy: { sequenceNumber: 'asc' },
          },
        },
      },
    },
    orderBy: { trainNumber: 'asc' },
  });
}

export async function createTrainWithSeats(data: CreateTrainInput, db: DbClient = prisma) {
  return db.train.create({
    data: {
      trainNumber: data.trainNumber,
      trainName: data.trainName,
      coachName: data.coachName,
      totalSeats: data.seats.length,
      ...(data.notice !== undefined ? { notice: data.notice } : {}),
      seats: {
        create: data.seats.map((seat) => ({
          seatNumber: seat.seatNumber,
          seatType: seat.seatType,
          price: new Prisma.Decimal(seat.price.toFixed(2)),
        })),
      },
    },
    include: {
      seats: { orderBy: { seatNumber: 'asc' } },
    },
  });
}

export async function findRouteByTrainId(trainId: string, db: DbClient = prisma) {
  return db.route.findUnique({ where: { trainId } });
}

export async function createRouteWithStations(
  trainId: string,
  stations: CreateRouteInput['stations'],
  db: DbClient = prisma,
) {
  return db.route.create({
    data: {
      trainId,
      routeStations: {
        create: stations.map((s) => ({
          stationId: s.stationId,
          sequenceNumber: s.sequenceNumber,
          arrivalTime: s.arrivalTime ?? null,
          departureTime: s.departureTime ?? null,
          distanceFromOrigin: s.distanceFromOrigin,
        })),
      },
    },
    include: {
      routeStations: {
        include: { station: true },
        orderBy: { sequenceNumber: 'asc' },
      },
    },
  });
}

// ============================================================================
// Schedules & Atomic Inventory / Cancellation Operations
// ============================================================================

export async function findScheduleByTrainAndDate(
  trainId: string,
  departureDate: Date,
  db: DbClient = prisma,
) {
  return db.schedule.findUnique({
    where: {
      trainId_departureDate: {
        trainId,
        departureDate,
      },
    },
  });
}

export async function findScheduleById(scheduleId: string, db: DbClient = prisma) {
  return db.schedule.findUnique({ where: { id: scheduleId } });
}

export async function listSchedules(query: ListSchedulesQuery, db: DbClient = prisma) {
  const where: Prisma.ScheduleWhereInput = {};
  if (query.trainId) {
    where.trainId = query.trainId;
  }
  if (query.status) {
    where.status = query.status;
  }
  if (query.date) {
    where.departureDate = new Date(`${query.date}T00:00:00.000Z`);
  }

  return db.schedule.findMany({
    where,
    include: {
      inventory: true,
      train: {
        include: {
          route: {
            include: {
              routeStations: {
                include: { station: true },
                orderBy: { sequenceNumber: 'asc' },
              },
            },
          },
        },
      },
    },
    orderBy: { departureDate: 'asc' },
  });
}

export async function createScheduleWithInventory(
  params: {
    trainId: string;
    trainNumber: string;
    trainName: string;
    departureDate: Date;
    seats: Array<{
      id: string;
      seatNumber: number;
      seatType: Prisma.SeatCreateManyInput['seatType'];
      price: Prisma.Decimal;
    }>;
    routeStops: Array<{
      stationId: string;
      stationName: string;
      stationCode: string;
      sequenceNumber: number;
    }>;
  },
  tx: Prisma.TransactionClient,
) {
  const schedule = await tx.schedule.create({
    data: {
      trainId: params.trainId,
      departureDate: params.departureDate,
      status: ScheduleStatus.ACTIVE,
    },
  });

  const scheduleInventory = await tx.scheduleInventory.create({
    data: {
      scheduleId: schedule.id,
      trainId: params.trainId,
      trainNumber: params.trainNumber,
      trainName: params.trainName,
      departureDate: params.departureDate,
      totalSeats: params.seats.length,
      available: params.seats.length,
      locked: 0,
      booked: 0,
      status: ScheduleStatus.ACTIVE,
    },
  });

  await tx.seatInventory.createMany({
    data: params.seats.map((seat) => ({
      scheduleInventoryId: scheduleInventory.id,
      scheduleId: schedule.id,
      seatId: seat.id,
      seatNumber: seat.seatNumber,
      seatType: seat.seatType,
      price: seat.price,
      status: SeatStatus.AVAILABLE,
    })),
  });

  await tx.routeStop.createMany({
    data: params.routeStops.map((stop) => ({
      scheduleId: schedule.id,
      stationId: stop.stationId,
      stationName: stop.stationName,
      stationCode: stop.stationCode,
      sequenceNumber: stop.sequenceNumber,
    })),
  });

  return { schedule, scheduleInventory };
}

export async function cancelScheduleAtomically(
  scheduleId: string,
  correlationId: string | undefined,
  tx: Prisma.TransactionClient,
) {
  const updatedSchedule = await tx.schedule.update({
    where: { id: scheduleId },
    data: { status: ScheduleStatus.CANCELLED },
  });

  await tx.scheduleInventory.updateMany({
    where: { scheduleId },
    data: {
      status: ScheduleStatus.CANCELLED,
      available: 0,
      locked: 0,
      booked: 0,
      version: { increment: 1 },
    },
  });

  await tx.seatInventory.updateMany({
    where: { scheduleId },
    data: {
      status: SeatStatus.CANCELLED,
      lockedBy: null,
      lockedAt: null,
      lockExpiresAt: null,
      bookingId: null,
      version: { increment: 1 },
    },
  });

  const deletedLocks = await tx.seatSegmentLock.deleteMany({
    where: { scheduleId },
  });

  const affectedBookings = await tx.booking.findMany({
    where: {
      scheduleId,
      status: { in: ACTIVE_BOOKING_STATUSES },
    },
    include: {
      user: { select: { id: true, email: true, firstName: true } },
      paymentOrders: {
        where: {
          status: { in: [PaymentOrderStatus.CAPTURED, PaymentOrderStatus.PARTIALLY_REFUNDED] },
        },
        select: { id: true, amount: true, currency: true },
      },
    },
  });

  if (affectedBookings.length > 0) {
    await tx.booking.updateMany({
      where: {
        id: { in: affectedBookings.map((b) => b.id) },
      },
      data: {
        status: BookingStatus.CANCELLED,
        failureReason: 'Schedule cancelled by operator',
        lockExpiresAt: null,
        version: { increment: 1 },
      },
    });

    const jobsToEnqueue: Prisma.JobCreateManyInput[] = [];

    for (const booking of affectedBookings) {
      for (const order of booking.paymentOrders) {
        jobsToEnqueue.push({
          type: 'ISSUE_REFUND',
          payload: {
            bookingId: booking.id,
            pnr: booking.pnr,
            paymentOrderId: order.id,
            amount: order.amount.toString(),
            currency: order.currency,
            reason: 'Schedule cancelled by operator',
          },
          ...(correlationId ? { correlationId } : {}),
        });
      }

      jobsToEnqueue.push({
        type: 'SEND_BOOKING_EMAIL',
        payload: {
          event: 'SCHEDULE_CANCELLED',
          bookingId: booking.id,
          pnr: booking.pnr,
          email: booking.user.email,
          firstName: booking.user.firstName,
          trainNumber: booking.trainNumber,
          trainName: booking.trainName,
          departureDate: booking.departureDate.toISOString().slice(0, 10),
        },
        ...(correlationId ? { correlationId } : {}),
      });
    }

    if (jobsToEnqueue.length > 0) {
      await tx.job.createMany({ data: jobsToEnqueue });
    }
  }

  return {
    schedule: updatedSchedule,
    deletedSegmentLocks: deletedLocks.count,
    cancelledBookings: affectedBookings.length,
    refundJobsQueued: affectedBookings.reduce((sum, b) => sum + b.paymentOrders.length, 0),
  };
}
