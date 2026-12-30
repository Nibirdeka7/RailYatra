import { logger } from '../../config/logger.js';
import { prisma } from '../../db/prisma.js';
import { ScheduleStatus } from '../../generated/prisma/client.js';
import {
  BadRequestError,
  ConflictError,
  ERROR_CODES,
  NotFoundError,
} from '../../shared/errors.js';
import * as catalogRepo from './catalog.repository.js';
import type {
  CreateRouteInput,
  CreateScheduleInput,
  CreateStationInput,
  CreateTrainInput,
  ListSchedulesQuery,
  ListStationsQuery,
} from './catalog.schemas.js';

function parseUtcDateOnly(dateString: string): Date {
  const parsed = new Date(`${dateString}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestError('Invalid departure date format. Use YYYY-MM-DD');
  }
  return parsed;
}

export async function createStation(input: CreateStationInput) {
  const [existingCode, existingName] = await Promise.all([
    catalogRepo.findStationByCode(input.code),
    catalogRepo.findStationByName(input.name),
  ]);

  if (existingCode) {
    throw new ConflictError(`Station code "${input.code}" already exists`, ERROR_CODES.CONFLICT);
  }
  if (existingName) {
    throw new ConflictError(`Station name "${input.name}" already exists`, ERROR_CODES.CONFLICT);
  }

  const station = await catalogRepo.createStationRecord(input);
  logger.info({ stationId: station.id, code: station.code }, 'station created');
  return station;
}

export async function getAllStations(query: ListStationsQuery) {
  const result = await catalogRepo.listStations(query);
  return {
    stations: result.stations,
    pagination: {
      page: query.page,
      limit: query.limit,
      total: result.total,
      totalPages: Math.ceil(result.total / query.limit),
    },
  };
}

export async function getStationById(stationId: string) {
  const station = await catalogRepo.findStationById(stationId);
  if (!station) {
    throw new NotFoundError('Station not found', ERROR_CODES.STATION_NOT_FOUND);
  }
  return station;
}

export async function createTrain(input: CreateTrainInput) {
  const existing = await catalogRepo.findTrainByNumber(input.trainNumber);
  if (existing) {
    throw new ConflictError(
      `Train "${input.trainNumber}" already exists`,
      ERROR_CODES.CONFLICT,
    );
  }

  const seatNumbers = input.seats.map((s) => s.seatNumber);
  if (new Set(seatNumbers).size !== seatNumbers.length) {
    throw new BadRequestError('Duplicate seat numbers found', ERROR_CODES.VALIDATION_ERROR);
  }

  const train = await catalogRepo.createTrainWithSeats(input);
  logger.info({ trainId: train.id, trainNumber: train.trainNumber }, 'train created');
  return train;
}

export async function getAllTrains() {
  return catalogRepo.listTrainsWithDetails();
}

export async function getTrainById(trainId: string) {
  const train = await catalogRepo.findTrainByIdWithDetails(trainId);
  if (!train) {
    throw new NotFoundError('Train not found', ERROR_CODES.TRAIN_NOT_FOUND);
  }
  return train;
}

export async function createRoute(trainId: string, input: CreateRouteInput) {
  const train = await catalogRepo.findTrainByIdWithDetails(trainId);
  if (!train) {
    throw new NotFoundError('Train not found', ERROR_CODES.TRAIN_NOT_FOUND);
  }

  const existingRoute = await catalogRepo.findRouteByTrainId(trainId);
  if (existingRoute) {
    throw new ConflictError('Route already exists for this train', ERROR_CODES.CONFLICT);
  }

  const stationIds = input.stations.map((s) => s.stationId);
  if (new Set(stationIds).size !== stationIds.length) {
    throw new BadRequestError('Duplicate stations found in route', ERROR_CODES.VALIDATION_ERROR);
  }

  const existingStations = await catalogRepo.findStationsByIds(stationIds);
  if (existingStations.length !== stationIds.length) {
    throw new BadRequestError('One or more station IDs are invalid', ERROR_CODES.STATION_NOT_FOUND);
  }

  const sorted = [...input.stations].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  for (let i = 0; i < sorted.length; i++) {
    const stop = sorted[i];
    if (!stop || stop.sequenceNumber !== i + 1) {
      throw new BadRequestError(
        'Sequence numbers must be continuous starting from 1',
        ERROR_CODES.VALIDATION_ERROR,
      );
    }
  }

  const route = await catalogRepo.createRouteWithStations(trainId, sorted);
  logger.info({ trainId, routeId: route.id, stops: sorted.length }, 'route created');
  return route;
}

export async function createSchedule(input: CreateScheduleInput) {
  const train = await catalogRepo.findTrainByIdWithDetails(input.trainId);
  if (!train) {
    throw new NotFoundError('Train not found', ERROR_CODES.TRAIN_NOT_FOUND);
  }
  if (!train.route || train.route.routeStations.length < 2) {
    throw new BadRequestError(
      'Train has no valid route defined. Create a route with at least 2 stations first.',
      ERROR_CODES.VALIDATION_ERROR,
    );
  }
  if (train.seats.length === 0) {
    throw new BadRequestError('Train has no seats defined.', ERROR_CODES.VALIDATION_ERROR);
  }

  const departureDate = parseUtcDateOnly(input.departureDate);
  const existing = await catalogRepo.findScheduleByTrainAndDate(input.trainId, departureDate);
  if (existing) {
    throw new ConflictError(
      'Schedule already exists for this train on this date',
      ERROR_CODES.CONFLICT,
    );
  }

  const routeStations = train.route.routeStations;
  const result = await prisma.$transaction(async (tx) => {
    return catalogRepo.createScheduleWithInventory(
      {
        trainId: train.id,
        trainNumber: train.trainNumber,
        trainName: train.trainName,
        departureDate,
        seats: train.seats.map((seat) => ({
          id: seat.id,
          seatNumber: seat.seatNumber,
          seatType: seat.seatType,
          price: seat.price,
        })),
        routeStops: routeStations.map((rs) => ({
          stationId: rs.station.id,
          stationName: rs.station.name,
          stationCode: rs.station.code,
          sequenceNumber: rs.sequenceNumber,
        })),
      },
      tx,
    );
  }, { maxWait: 10_000, timeout: 20_000 });

  logger.info(
    {
      scheduleId: result.schedule.id,
      trainNumber: train.trainNumber,
      departureDate: input.departureDate,
    },
    'schedule and inventory initialized atomically',
  );

  return result;
}

export async function getAllSchedules(query: ListSchedulesQuery) {
  return catalogRepo.listSchedules(query);
}

export async function cancelSchedule(scheduleId: string, correlationId?: string) {
  const existing = await catalogRepo.findScheduleById(scheduleId);
  if (!existing) {
    throw new NotFoundError('Schedule not found', ERROR_CODES.NOT_FOUND);
  }
  if (existing.status === ScheduleStatus.CANCELLED) {
    throw new ConflictError('Schedule is already cancelled', ERROR_CODES.STALE_STATE);
  }

  const result = await prisma.$transaction(async (tx) => {
    return catalogRepo.cancelScheduleAtomically(scheduleId, correlationId, tx);
  }, { maxWait: 10_000, timeout: 20_000 });

  logger.info(
    {
      scheduleId,
      cancelledBookings: result.cancelledBookings,
      deletedSegmentLocks: result.deletedSegmentLocks,
      refundJobsQueued: result.refundJobsQueued,
    },
    'schedule cancelled atomically',
  );

  return result;
}
