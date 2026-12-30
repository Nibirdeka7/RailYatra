import { createHash, randomInt } from 'node:crypto';
import { Prisma, SeatType } from '../../generated/prisma/client.js';
import type { PassengerInput } from './booking.schemas.js';

export const CONFIRMATION_TTL_SECONDS = 5 * 60;

/**
 * Computes exact total fare using `Prisma.Decimal` arithmetic (zero IEEE-754 float drift).
 */
export function computeTotalFare(prices: Array<Prisma.Decimal | string | number>): Prisma.Decimal {
  let total = new Prisma.Decimal(0);
  for (const price of prices) {
    total = total.add(new Prisma.Decimal(price));
  }
  return total.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/**
 * Generates a 10-character Rail Yatra PNR (e.g. `RG48291037`).
 */
export function generatePnr(): string {
  const digits = randomInt(10_000_000, 100_000_000).toString();
  return `RG${digits}`;
}

/**
 * Computes a deterministic SHA-256 hash of a booking request payload so a
 * 5-minute single-use `BookingConfirmation` handle cannot be replayed with tampered parameters.
 */
export function computeCanonicalBookingHash(params: {
  userId: string;
  scheduleId: string;
  fromStationId: string;
  toStationId: string;
  seatIds: string[];
  passengers: PassengerInput[];
}): string {
  const canonical = {
    userId: params.userId,
    scheduleId: params.scheduleId,
    fromStationId: params.fromStationId,
    toStationId: params.toStationId,
    seatIds: [...params.seatIds].sort(),
    passengers: params.passengers.map((p) => ({
      name: p.name.trim(),
      age: p.age,
      gender: p.gender,
    })),
  };

  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export interface SuggestedSeniorSeat {
  seatId: string;
  seatNumber: number;
  seatType: SeatType;
  price: string;
}

/**
 * If any passenger is aged >= 60, returns available LOWER / SIDE_LOWER seats as suggestions.
 */
export function suggestSeniorBerths(
  availableSeats: Array<{
    seatId: string;
    seatNumber: number;
    seatType: SeatType;
    price: Prisma.Decimal | string;
    segmentStatus?: 'AVAILABLE' | 'UNAVAILABLE';
  }>,
  passengers: PassengerInput[],
  maxSuggestions = 4,
): SuggestedSeniorSeat[] {
  const hasSenior = passengers.some((p) => p.age >= 60);
  if (!hasSenior) {
    return [];
  }

  return availableSeats
    .filter(
      (s) =>
        (s.segmentStatus === undefined || s.segmentStatus === 'AVAILABLE') &&
        (s.seatType === SeatType.LOWER || s.seatType === SeatType.SIDE_LOWER),
    )
    .sort((a, b) => a.seatNumber - b.seatNumber)
    .slice(0, maxSuggestions)
    .map((s) => ({
      seatId: s.seatId,
      seatNumber: s.seatNumber,
      seatType: s.seatType,
      price: s.price.toString(),
    }));
}
