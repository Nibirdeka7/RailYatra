import { describe, expect, it } from 'vitest';
import { Prisma, SeatType } from '../../src/generated/prisma/client.js';
import {
  computeCanonicalBookingHash,
  computeTotalFare,
  suggestSeniorBerths,
} from '../../src/modules/booking/booking.utils.js';

describe('booking Decimal fare & confirmation hash utilities', () => {
  it('computes exact Decimal totals without IEEE-754 floating-point drift', () => {
    const total = computeTotalFare(['0.10', '0.20', new Prisma.Decimal('1850.55')]);
    expect(total.toFixed(2)).toBe('1850.85');
  });

  it('produces identical canonical hashes regardless of seatId ordering', () => {
    const h1 = computeCanonicalBookingHash({
      userId: 'user-1',
      scheduleId: 'sched-1',
      fromStationId: 'st-a',
      toStationId: 'st-b',
      seatIds: ['seat-2', 'seat-1'],
      passengers: [
        { name: 'Aarav', age: 30, gender: 'MALE' },
        { name: 'Meera', age: 62, gender: 'FEMALE' },
      ],
    });

    const h2 = computeCanonicalBookingHash({
      userId: 'user-1',
      scheduleId: 'sched-1',
      fromStationId: 'st-a',
      toStationId: 'st-b',
      seatIds: ['seat-1', 'seat-2'],
      passengers: [
        { name: '  Aarav  ', age: 30, gender: 'MALE' },
        { name: 'Meera', age: 62, gender: 'FEMALE' },
      ],
    });

    const hDifferent = computeCanonicalBookingHash({
      userId: 'user-2',
      scheduleId: 'sched-1',
      fromStationId: 'st-a',
      toStationId: 'st-b',
      seatIds: ['seat-1', 'seat-2'],
      passengers: [
        { name: 'Aarav', age: 30, gender: 'MALE' },
        { name: 'Meera', age: 62, gender: 'FEMALE' },
      ],
    });

    expect(h1).toBe(h2);
    expect(h1).not.toBe(hDifferent);
  });

  it('auto-suggests available LOWER and SIDE_LOWER berths only when a passenger is age >= 60', () => {
    const seats = [
      { seatId: 's1', seatNumber: 1, seatType: SeatType.UPPER, price: '1000.00', segmentStatus: 'AVAILABLE' as const },
      { seatId: 's2', seatNumber: 2, seatType: SeatType.LOWER, price: '1150.00', segmentStatus: 'UNAVAILABLE' as const },
      { seatId: 's3', seatNumber: 3, seatType: SeatType.SIDE_LOWER, price: '1100.00', segmentStatus: 'AVAILABLE' as const },
      { seatId: 's4', seatNumber: 4, seatType: SeatType.LOWER, price: '1150.00', segmentStatus: 'AVAILABLE' as const },
    ];

    expect(suggestSeniorBerths(seats, [{ name: 'Young', age: 25, gender: 'MALE' }])).toEqual([]);

    const suggestions = suggestSeniorBerths(seats, [{ name: 'Senior', age: 65, gender: 'FEMALE' }]);
    expect(suggestions.map((s) => s.seatId)).toEqual(['s3', 's4']);
  });
});
