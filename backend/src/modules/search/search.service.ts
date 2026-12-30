import { SeatStatus, SeatType } from '../../generated/prisma/client.js';
import { sanitizeCatalogText } from '../../shared/promptSanitizer.js';
import * as searchRepo from './search.repository.js';
import type { AutocompleteQuery, SearchTrainsQuery } from './search.schemas.js';

const ALL_SEAT_TYPES: SeatType[] = [
  SeatType.LOWER,
  SeatType.MIDDLE,
  SeatType.UPPER,
  SeatType.SIDE_LOWER,
  SeatType.SIDE_UPPER,
];

function createEmptyByType(): searchRepo.SeatSummaryByType {
  return {
    [SeatType.LOWER]: { total: 0, available: 0, minPrice: null, maxPrice: null },
    [SeatType.MIDDLE]: { total: 0, available: 0, minPrice: null, maxPrice: null },
    [SeatType.UPPER]: { total: 0, available: 0, minPrice: null, maxPrice: null },
    [SeatType.SIDE_LOWER]: { total: 0, available: 0, minPrice: null, maxPrice: null },
    [SeatType.SIDE_UPPER]: { total: 0, available: 0, minPrice: null, maxPrice: null },
  };
}

function isSegmentOverlapping(aFrom: number, aTo: number, bFrom: number, bTo: number): boolean {
  return aFrom < bTo && bFrom < aTo;
}

function isLockActive(status: SeatStatus, lockExpiresAt: Date | null, nowMs: number): boolean {
  if (status === SeatStatus.BOOKED) {
    return true;
  }
  if (status === SeatStatus.LOCKED) {
    return lockExpiresAt === null || lockExpiresAt.getTime() > nowMs;
  }
  return false;
}

export async function autocompleteStations(query: AutocompleteQuery) {
  const rows = await searchRepo.fuzzySearchStations(query.q, query.limit, 0.25);

  return rows.map((row) => {
    const desc = sanitizeCatalogText(row.description);
    return {
      stationId: row.id,
      name: row.name,
      code: row.code,
      city: row.city,
      state: row.state,
      description: desc.sanitized,
      score: Number(row.score.toFixed(3)),
    };
  });
}

async function resolveStation(input: string): Promise<searchRepo.StationMatchRow | null> {
  const matches = await searchRepo.fuzzySearchStations(input, 1, 0.25);
  return matches[0] ?? null;
}

export async function searchTrains(query: SearchTrainsQuery) {
  const [fromStation, toStation] = await Promise.all([
    resolveStation(query.from),
    resolveStation(query.to),
  ]);

  if (!fromStation) {
    return {
      from: null,
      to: toStation ? { id: toStation.id, name: toStation.name, code: toStation.code } : null,
      date: query.date ?? 'any',
      count: 0,
      trains: [],
      message: `Station "${query.from}" not found`,
    };
  }

  if (!toStation) {
    return {
      from: { id: fromStation.id, name: fromStation.name, code: fromStation.code },
      to: null,
      date: query.date ?? 'any',
      count: 0,
      trains: [],
      message: `Station "${query.to}" not found`,
    };
  }

  if (fromStation.id === toStation.id) {
    return {
      from: { id: fromStation.id, name: fromStation.name, code: fromStation.code },
      to: { id: toStation.id, name: toStation.name, code: toStation.code },
      date: query.date ?? 'any',
      count: 0,
      trains: [],
      message: 'Origin and destination stations must be different',
    };
  }

  const schedules = await searchRepo.findActiveSchedulesBetweenStations({
    fromStationId: fromStation.id,
    toStationId: toStation.id,
    ...(query.date ? { date: query.date } : {}),
  });

  const nowMs = Date.now();
  const results = [];

  for (const sched of schedules) {
    const routeStations = sched.train.route?.routeStations ?? [];
    const fromStop = routeStations.find((rs) => rs.stationId === fromStation.id);
    const toStop = routeStations.find((rs) => rs.stationId === toStation.id);

    if (!fromStop || !toStop || fromStop.sequenceNumber >= toStop.sequenceNumber) {
      continue;
    }

    const fromSeq = fromStop.sequenceNumber;
    const toSeq = toStop.sequenceNumber;

    // Identify seats blocked for this exact half-open segment [fromSeq, toSeq)
    const blockedSeatIds = new Set<string>();
    const seatIdsWithSegmentLocks = new Set<string>();

    for (const lock of sched.seatSegmentLocks) {
      if (!isLockActive(lock.status, lock.lockExpiresAt, nowMs)) {
        continue;
      }
      seatIdsWithSegmentLocks.add(lock.seatId);
      if (isSegmentOverlapping(lock.fromSeq, lock.toSeq, fromSeq, toSeq)) {
        blockedSeatIds.add(lock.seatId);
      }
    }

    const byType = createEmptyByType();
    let totalSeats = 0;
    let availableSeats = 0;
    let overallMinPrice: number | null = null;
    let overallMaxPrice: number | null = null;

    for (const seat of sched.seatInventories) {
      const priceNum = Number(seat.price.toString());
      const bucket = byType[seat.seatType];

      bucket.total++;
      totalSeats++;

      if (bucket.minPrice === null || priceNum < bucket.minPrice) {
        bucket.minPrice = priceNum;
      }
      if (bucket.maxPrice === null || priceNum > bucket.maxPrice) {
        bucket.maxPrice = priceNum;
      }
      if (overallMinPrice === null || priceNum < overallMinPrice) {
        overallMinPrice = priceNum;
      }
      if (overallMaxPrice === null || priceNum > overallMaxPrice) {
        overallMaxPrice = priceNum;
      }

      // If segment locks exist for this seat, overlap check is authoritative;
      // otherwise respect any non-segment lock/booking state on seat_inventories.
      const isBlockedBySegment = blockedSeatIds.has(seat.seatId);
      const isBlockedByWholeSeat =
        !seatIdsWithSegmentLocks.has(seat.seatId) &&
        isLockActive(seat.status, seat.lockExpiresAt, nowMs);

      if (!isBlockedBySegment && !isBlockedByWholeSeat) {
        bucket.available++;
        availableSeats++;
      }
    }

    if (query.seatType && byType[query.seatType].total === 0) {
      continue;
    }

    const distance = Number(
      Math.max(0, toStop.distanceFromOrigin - fromStop.distanceFromOrigin).toFixed(2),
    );
    const sanitizedNotice = sanitizeCatalogText(sched.train.notice);

    const legacyTypeCounts = Object.fromEntries(
      ALL_SEAT_TYPES.map((type) => [type, byType[type].available]),
    ) as Record<SeatType, number>;

    const filteredBucket = query.seatType ? byType[query.seatType] : null;
    results.push({
      scheduleId: sched.id,
      trainId: sched.train.id,
      trainNumber: sched.train.trainNumber,
      trainName: sched.train.trainName,
      coachName: sched.train.coachName,
      departureDate: sched.departureDate.toISOString().slice(0, 10),
      status: sched.status,
      fromStation: {
        stationId: fromStop.station.id,
        name: fromStop.station.name,
        code: fromStop.station.code,
        city: fromStop.station.city,
        departureTime: fromStop.departureTime,
        sequenceNumber: fromSeq,
      },
      toStation: {
        stationId: toStop.station.id,
        name: toStop.station.name,
        code: toStop.station.code,
        city: toStop.station.city,
        arrivalTime: toStop.arrivalTime,
        sequenceNumber: toSeq,
      },
      // Legacy-compatible aliases for smooth frontend migration
      from: {
        name: fromStop.station.name,
        code: fromStop.station.code,
        departure: fromStop.departureTime,
        stationId: fromStop.station.id,
        sequenceNumber: fromSeq,
      },
      to: {
        name: toStop.station.name,
        code: toStop.station.code,
        arrival: toStop.arrivalTime,
        stationId: toStop.station.id,
        sequenceNumber: toSeq,
      },
      fromSeq,
      toSeq,
      timings: {
        departureTime: fromStop.departureTime,
        arrivalTime: toStop.arrivalTime,
      },
      distance,
      fareRange: {
        min: filteredBucket ? filteredBucket.minPrice : overallMinPrice,
        max: filteredBucket ? filteredBucket.maxPrice : overallMaxPrice,
        currency: 'INR',
      },
      seatSummary: {
        total: totalSeats,
        available: availableSeats,
        ...legacyTypeCounts,
        byType,
      },
      notice: sanitizedNotice.sanitized,
      noticeFlagged: sanitizedNotice.flagged,
    });
  }

  return {
    from: {
      id: fromStation.id,
      name: fromStation.name,
      code: fromStation.code,
      resolved: fromStation.name,
    },
    to: {
      id: toStation.id,
      name: toStation.name,
      code: toStation.code,
      resolved: toStation.name,
    },
    date: query.date ?? 'any',
    count: results.length,
    trains: results,
  };
}
