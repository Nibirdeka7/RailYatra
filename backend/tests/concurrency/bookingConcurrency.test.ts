import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient, ScheduleStatus, SeatStatus, SeatType, UserRole } from '../../src/generated/prisma/client.js';
import * as bookingService from '../../src/modules/booking/booking.service.js';
import * as paymentService from '../../src/modules/payment/payment.service.js';
import { ConflictError, ERROR_CODES } from '../../src/shared/errors.js';

const TEST_DB_URL = process.env['TEST_DATABASE_URL'];
const suite = TEST_DB_URL ? describe : describe.skip;

suite('Booking & payment concurrency / chaos tests (requires TEST_DATABASE_URL)', () => {
  let pool: pg.Pool;
  let db: PrismaClient;

  let userIds: string[] = [];
  let scheduleId = '';
  let stationIds: string[] = [];
  let seatId = '';
  let trainId = '';
  let routeId = '';

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: TEST_DB_URL });
    db = new PrismaClient({ adapter: new PrismaPg(pool) });

    // Create 20 synthetic test users
    userIds = [];
    for (let i = 0; i < 20; i++) {
      const u = await db.user.create({
        data: {
          firstName: `Race${i}`,
          lastName: 'Tester',
          email: `race-${randomUUID()}@rail-genie.test`,
          emailVerified: true,
          role: UserRole.USER,
        },
      });
      userIds.push(u.id);
    }

    // Create 5 stations along a synthetic corridor [1..5]
    stationIds = [];
    const prefix = randomUUID().slice(0, 4).toUpperCase();
    for (let seq = 1; seq <= 5; seq++) {
      const st = await db.station.create({
        data: {
          name: `Chaos Station ${prefix}-${seq}`,
          code: `C${prefix}${seq}`.slice(0, 10),
          city: `ChaosCity${seq}`,
        },
      });
      stationIds.push(st.id);
    }

    const train = await db.train.create({
      data: {
        trainNumber: `9${Math.floor(1000 + Math.random() * 8999)}`,
        trainName: `Chaos Express ${prefix}`,
        coachName: 'A1',
        totalSeats: 1,
      },
    });
    trainId = train.id;

    const seat = await db.seat.create({
      data: {
        trainId,
        seatNumber: 1,
        seatType: SeatType.LOWER,
        price: '1200.00',
      },
    });
    seatId = seat.id;

    const route = await db.route.create({ data: { trainId } });
    routeId = route.id;
    await db.routeStation.createMany({
      data: stationIds.map((stId, idx) => ({
        routeId,
        stationId: stId,
        sequenceNumber: idx + 1,
        distanceFromOrigin: idx * 200,
      })),
    });

    const departureDate = new Date(Date.now() + 7 * 86_400_000);
    departureDate.setUTCHours(0, 0, 0, 0);

    const schedule = await db.schedule.create({
      data: { trainId, departureDate, status: ScheduleStatus.ACTIVE },
    });
    scheduleId = schedule.id;

    const inv = await db.scheduleInventory.create({
      data: {
        scheduleId,
        trainId,
        trainNumber: train.trainNumber,
        trainName: train.trainName,
        departureDate,
        totalSeats: 1,
        available: 1,
        status: ScheduleStatus.ACTIVE,
      },
    });

    await db.seatInventory.create({
      data: {
        scheduleInventoryId: inv.id,
        scheduleId,
        seatId,
        seatNumber: 1,
        seatType: SeatType.LOWER,
        price: '1200.00',
        status: SeatStatus.AVAILABLE,
      },
    });

    await db.routeStop.createMany({
      data: stationIds.map((stId, idx) => ({
        scheduleId,
        stationId: stId,
        stationName: `Chaos Station ${prefix}-${idx + 1}`,
        stationCode: `C${prefix}${idx + 1}`.slice(0, 10),
        sequenceNumber: idx + 1,
      })),
    });
  });

  afterAll(async () => {
    if (db) {
      const bookings = await db.booking.findMany({
        where: { scheduleId },
        select: { id: true, idempotencyKey: true },
      });
      const bookingIds = bookings.map((b) => b.id);
      const idempKeys = bookings.flatMap((b) => [
        `booking:${b.idempotencyKey}`,
        `payment-order:${b.idempotencyKey}-payment`,
      ]);
      if (bookingIds.length > 0) {
        await db.job.deleteMany({
          where: {
            OR: bookingIds.map((bid) => ({
              payload: { path: ['bookingId'], equals: bid },
            })),
          },
        });
      }
      if (idempKeys.length > 0) {
        await db.idempotencyRecord.deleteMany({ where: { eventKey: { in: idempKeys } } });
      }
      await db.paymentAuditLog.deleteMany({ where: { paymentOrder: { userId: { in: userIds } } } });
      await db.refund.deleteMany({ where: { paymentOrder: { userId: { in: userIds } } } });
      await db.paymentOrder.deleteMany({ where: { userId: { in: userIds } } });
      await db.seatSegmentLock.deleteMany({ where: { scheduleId } });
      await db.booking.deleteMany({ where: { scheduleId } });
      await db.schedule.deleteMany({ where: { id: scheduleId } });
      await db.route.deleteMany({ where: { id: routeId } });
      await db.train.deleteMany({ where: { id: trainId } });
      await db.station.deleteMany({ where: { id: { in: stationIds } } });
      await db.user.deleteMany({ where: { id: { in: userIds } } });
      await db.$disconnect();
    }
    if (pool) {
      await pool.end();
    }
  });

  it('1. overlapping-segment double-booking race: 1 success, 19 clean 409s, 0 overlapping rows', async () => {
    const requests = userIds.map((uid, idx) => {
      const fromStationId = idx % 2 === 0 ? stationIds[0]! : stationIds[1]!;
      const toStationId = idx % 2 === 0 ? stationIds[2]! : stationIds[3]!;
      return bookingService.createBooking(uid, {
        scheduleId,
        fromStationId,
        toStationId,
        seatIds: [seatId],
        passengers: [{ name: `Pax ${idx}`, age: 28, gender: 'MALE' }],
        idempotencyKey: `overlap-race-${randomUUID()}`,
      });
    });

    const settled = await Promise.allSettled(requests);
    const fulfilled = settled.filter((r) => r.status === 'fulfilled');
    const rejected = settled.filter((r): r is PromiseRejectedResult => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(19);
    for (const r of rejected) {
      expect(r.reason).toBeInstanceOf(ConflictError);
      const err = r.reason as ConflictError;
      expect(err.statusCode).toBe(409);
      expect([ERROR_CODES.SEATS_LOCKED, ERROR_CODES.SEATS_UNAVAILABLE]).toContain(err.code);
    }

    const overlaps = await db.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*)::bigint AS count
      FROM "seat_segment_locks" a
      JOIN "seat_segment_locks" b
        ON a."scheduleId" = b."scheduleId"
       AND a."seatId" = b."seatId"
       AND a."id" < b."id"
       AND a."fromSeq" < b."toSeq"
       AND b."fromSeq" < a."toSeq"
      WHERE a."scheduleId" = ${scheduleId}
    `;
    expect(Number(overlaps[0]?.count ?? 0)).toBe(0);
  });

  it('2. non-overlapping segments (1->3 and 3->5) both succeed simultaneously', async () => {
    await db.seatSegmentLock.deleteMany({ where: { scheduleId } });
    await db.booking.deleteMany({ where: { scheduleId } });

    const [a, b] = await Promise.all([
      bookingService.createBooking(userIds[0]!, {
        scheduleId,
        fromStationId: stationIds[0]!,
        toStationId: stationIds[2]!,
        seatIds: [seatId],
        passengers: [{ name: 'Seg A', age: 30, gender: 'MALE' }],
        idempotencyKey: `non-overlap-a-${randomUUID()}`,
      }),
      bookingService.createBooking(userIds[1]!, {
        scheduleId,
        fromStationId: stationIds[2]!,
        toStationId: stationIds[4]!,
        seatIds: [seatId],
        passengers: [{ name: 'Seg B', age: 32, gender: 'FEMALE' }],
        idempotencyKey: `non-overlap-b-${randomUUID()}`,
      }),
    ]);

    expect(a).toBeTruthy();
    expect(b).toBeTruthy();
  });

  it('3. late-capture after lock expiry keeps booking EXPIRED, marks order CAPTURED, queues 1 refund job', async () => {
    await db.seatSegmentLock.deleteMany({ where: { scheduleId } });
    await db.booking.deleteMany({ where: { scheduleId } });

    const created = (await bookingService.createBooking(userIds[2]!, {
      scheduleId,
      fromStationId: stationIds[0]!,
      toStationId: stationIds[2]!,
      seatIds: [seatId],
      passengers: [{ name: 'Late Cap', age: 40, gender: 'MALE' }],
      idempotencyKey: `late-cap-${randomUUID()}`,
    })) as { bookingId: string; paymentOrder: { paymentOrderId: string } };

    // Simulate expiry sweep completing before payment arrives
    await db.seatSegmentLock.updateMany({
      where: { bookingId: created.bookingId },
      data: { lockExpiresAt: new Date(Date.now() - 60_000) },
    });
    await db.booking.update({
      where: { id: created.bookingId },
      data: { status: 'EXPIRED', lockExpiresAt: null },
    });

    await paymentService.capturePaymentAtomically({
      paymentOrderId: created.paymentOrder.paymentOrderId,
      gatewayPaymentId: `pay_late_${randomUUID().slice(0, 8)}`,
      gatewaySignature: 'sig',
      auditAction: 'TEST_LATE_CAPTURE',
    });

    const booking = await db.booking.findUniqueOrThrow({ where: { id: created.bookingId } });
    const order = await db.paymentOrder.findUniqueOrThrow({
      where: { id: created.paymentOrder.paymentOrderId },
    });
    const refundJobs = await db.job.findMany({
      where: {
        type: 'ISSUE_REFUND',
        payload: { path: ['bookingId'], equals: created.bookingId },
      },
    });

    expect(booking.status).toBe('EXPIRED');
    expect(order.status).toBe('CAPTURED');
    expect(refundJobs).toHaveLength(1);
  });

  it('4. duplicate webhook & idempotency race creates 1 booking, 1 order, 1 confirmation email job', async () => {
    await db.seatSegmentLock.deleteMany({ where: { scheduleId } });
    await db.booking.deleteMany({ where: { scheduleId } });

    const sharedKey = `dup-race-${randomUUID()}`;
    const createAttempts = Array.from({ length: 5 }, () =>
      bookingService.createBooking(userIds[3]!, {
        scheduleId,
        fromStationId: stationIds[0]!,
        toStationId: stationIds[2]!,
        seatIds: [seatId],
        passengers: [{ name: 'Idemp User', age: 29, gender: 'OTHER' }],
        idempotencyKey: sharedKey,
      }),
    );

    const results = await Promise.allSettled(createAttempts);
    const winner = results.find((r) => r.status === 'fulfilled');
    expect(winner).toBeDefined();

    const booking = await db.booking.findUniqueOrThrow({ where: { idempotencyKey: sharedKey } });
    const orders = await db.paymentOrder.findMany({ where: { bookingId: booking.id } });
    expect(orders).toHaveLength(1);

    const paymentId = `pay_dup_${randomUUID().slice(0, 8)}`;
    await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        paymentService.capturePaymentAtomically({
          paymentOrderId: orders[0]!.id,
          gatewayPaymentId: paymentId,
          gatewaySignature: 'sig',
          auditAction: 'TEST_DUP_WEBHOOK',
        }),
      ),
    );

    const confirmEmails = await db.job.findMany({
      where: {
        type: 'SEND_BOOKING_EMAIL',
        payload: { path: ['bookingId'], equals: booking.id },
      },
    });
    expect(confirmEmails).toHaveLength(1);
  });
});
