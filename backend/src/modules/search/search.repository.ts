import { prisma } from '../../db/prisma.js';
import {
  ScheduleStatus,
  SeatStatus,
  type SeatType,
} from '../../generated/prisma/client.js';

export interface StationMatchRow {
  id: string;
  name: string;
  code: string;
  city: string;
  state: string | null;
  description: string | null;
  score: number;
}

/**
 * Fuzzy station search using PostgreSQL `pg_trgm` `similarity()` plus `ILIKE`
 * prefix fallback via strictly parameterized raw SQL.
 */
export async function fuzzySearchStations(
  query: string,
  limit: number,
  minSimilarity = 0.2,
): Promise<StationMatchRow[]> {
  const trimmed = query.trim();
  const prefix = `${trimmed}%`;

  return prisma.$queryRaw<StationMatchRow[]>`
    SELECT
      "id",
      "name",
      "code",
      "city",
      "state",
      "description",
      GREATEST(
        CASE WHEN LOWER("code") = LOWER(${trimmed}) THEN 2.0 ELSE 0.0 END,
        CASE WHEN "code" ILIKE ${prefix} THEN 1.2 ELSE 0.0 END,
        CASE WHEN "name" ILIKE ${prefix} OR "city" ILIKE ${prefix} THEN 1.0 ELSE 0.0 END,
        similarity(LOWER("name"), LOWER(${trimmed})),
        similarity(LOWER("city"), LOWER(${trimmed})),
        similarity(LOWER("code"), LOWER(${trimmed})),
        word_similarity(LOWER(${trimmed}), LOWER("name")),
        word_similarity(LOWER(${trimmed}), LOWER("city"))
      )::float8 AS "score"
    FROM "stations"
    WHERE
      LOWER("code") = LOWER(${trimmed})
      OR "code" ILIKE ${prefix}
      OR "name" ILIKE ${prefix}
      OR "city" ILIKE ${prefix}
      OR similarity(LOWER("name"), LOWER(${trimmed})) >= ${minSimilarity}
      OR similarity(LOWER("city"), LOWER(${trimmed})) >= ${minSimilarity}
      OR similarity(LOWER("code"), LOWER(${trimmed})) >= ${minSimilarity}
      OR word_similarity(LOWER(${trimmed}), LOWER("name")) >= ${minSimilarity}
      OR word_similarity(LOWER(${trimmed}), LOWER("city")) >= ${minSimilarity}
    ORDER BY
      "score" DESC,
      GREATEST(
        strict_word_similarity(LOWER(${trimmed}), LOWER("name")),
        strict_word_similarity(LOWER(${trimmed}), LOWER("city"))
      ) DESC,
      GREATEST(
        similarity(LOWER("name"), LOWER(${trimmed})),
        similarity(LOWER("city"), LOWER(${trimmed}))
      ) DESC,
      "name" ASC
    LIMIT ${limit}
  `;
}

export async function findActiveSchedulesBetweenStations(params: {
  fromStationId: string;
  toStationId: string;
  date?: string;
}) {
  const dateFilter = params.date
    ? new Date(`${params.date}T00:00:00.000Z`)
    : { gte: new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z') };

  return prisma.schedule.findMany({
    where: {
      status: ScheduleStatus.ACTIVE,
      departureDate: dateFilter,
      train: {
        route: {
          AND: [
            { routeStations: { some: { stationId: params.fromStationId } } },
            { routeStations: { some: { stationId: params.toStationId } } },
          ],
        },
      },
    },
    include: {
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
      seatInventories: {
        where: { status: { not: SeatStatus.CANCELLED } },
        select: {
          seatId: true,
          seatType: true,
          price: true,
          status: true,
          lockExpiresAt: true,
        },
      },
      seatSegmentLocks: {
        where: {
          status: { in: [SeatStatus.LOCKED, SeatStatus.BOOKED] },
        },
        select: {
          seatId: true,
          fromSeq: true,
          toSeq: true,
          status: true,
          lockExpiresAt: true,
        },
      },
    },
    orderBy: [{ departureDate: 'asc' }, { train: { trainNumber: 'asc' } }],
    take: 50,
  });
}

export type ScheduleSearchRow = Awaited<
  ReturnType<typeof findActiveSchedulesBetweenStations>
>[number];

export interface SeatTypeBucket {
  total: number;
  available: number;
  minPrice: number | null;
  maxPrice: number | null;
}

export type SeatSummaryByType = Record<SeatType, SeatTypeBucket>;
