import { randomUUID } from 'node:crypto';
import { disconnectDatabase, disconnectRedis, env, logger } from './config/index.js';
import { prisma } from './db/prisma.js';
import { BookingStatus, JobStatus, type Prisma } from './generated/prisma/client.js';
import { bookingEvents } from './modules/booking/bookingEvents.js';
import * as inventoryService from './modules/inventory/inventory.service.js';
import { emailService } from './modules/notifications/email.service.js';
import type { BookingTemplateData } from './modules/notifications/email.templates.js';
import * as paymentService from './modules/payment/payment.service.js';

const WORKER_ID = `worker-${process.pid}-${randomUUID().slice(0, 8)}`;
const JOB_POLL_INTERVAL_MS = 2_000;
const EXPIRY_SWEEP_INTERVAL_MS = 15_000;
const JOB_BATCH_SIZE = 5;
const EXPIRY_BATCH_SIZE = 25;

let isShuttingDown = false;
let jobTimer: NodeJS.Timeout | undefined;
let expiryTimer: NodeJS.Timeout | undefined;
const activeTasks = new Set<Promise<void>>();

interface ClaimedJobRow {
  id: string;
  type: string;
  payload: Prisma.JsonValue;
  attempts: number;
  maxAttempts: number;
  correlationId: string | null;
}

interface ExpiredBookingRow {
  id: string;
  pnr: string;
  userId: string;
  scheduleId: string;
  version: number;
}

function trackTask(promise: Promise<void>): void {
  activeTasks.add(promise);
  void promise.finally(() => {
    activeTasks.delete(promise);
  });
}

async function claimDueJobs(): Promise<ClaimedJobRow[]> {
  return prisma.$queryRaw<ClaimedJobRow[]>`
    WITH due AS (
      SELECT "id"
      FROM "jobs"
      WHERE (
        ("status" = 'PENDING'::"JobStatus" AND "runAt" <= NOW())
        OR ("status" = 'PROCESSING'::"JobStatus" AND "lockedAt" < NOW() - INTERVAL '5 minutes')
      )
      ORDER BY "runAt" ASC
      LIMIT ${JOB_BATCH_SIZE}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE "jobs" AS j
    SET "status" = 'PROCESSING'::"JobStatus",
        "lockedAt" = NOW(),
        "lockedBy" = ${WORKER_ID},
        "attempts" = j."attempts" + 1,
        "updatedAt" = NOW()
    FROM due
    WHERE j."id" = due."id"
    RETURNING j."id", j."type", j."payload", j."attempts", j."maxAttempts", j."correlationId"
  `;
}

function asString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return fallback;
}

async function dispatchJob(job: ClaimedJobRow): Promise<void> {
  const payload = (job.payload ?? {}) as Record<string, unknown>;
  const correlationId = job.correlationId ?? undefined;

  switch (job.type) {
    case 'PROCESS_WEBHOOK': {
      const webhookInboxId =
        typeof payload['webhookInboxId'] === 'string' ? payload['webhookInboxId'] : null;
      if (!webhookInboxId) {
        throw new Error('PROCESS_WEBHOOK job missing webhookInboxId');
      }
      await paymentService.processWebhookInboxJob(webhookInboxId, correlationId);
      return;
    }

    case 'SEND_OTP_EMAIL': {
      const email = asString(payload['email']);
      const otp = asString(payload['otp']);
      const ttlMinutes = Number(payload['ttlMinutes'] ?? 5);
      await emailService.sendOtpEmail(email, otp, ttlMinutes);
      return;
    }

    case 'SEND_WELCOME_EMAIL': {
      const email = asString(payload['email']);
      const firstName = asString(payload['firstName'], 'Traveler');
      await emailService.sendWelcomeEmail(email, firstName);
      return;
    }

    case 'SEND_BOOKING_EMAIL': {
      const event = asString(payload['event']);
      const email = asString(payload['email']);
      if (!email) {
        logger.warn({ jobId: job.id, event }, 'SEND_BOOKING_EMAIL missing recipient email');
        return;
      }

      const templateData: BookingTemplateData = {
        bookingId: asString(payload['bookingId']),
        ...(typeof payload['pnr'] === 'string' ? { pnr: payload['pnr'] } : {}),
        ...(typeof payload['firstName'] === 'string' ? { firstName: payload['firstName'] } : {}),
        ...(typeof payload['trainName'] === 'string' ? { trainName: payload['trainName'] } : {}),
        ...(typeof payload['trainNumber'] === 'string' ? { trainNumber: payload['trainNumber'] } : {}),
        ...(typeof payload['fromStationName'] === 'string'
          ? { fromStationName: payload['fromStationName'] }
          : {}),
        ...(typeof payload['toStationName'] === 'string'
          ? { toStationName: payload['toStationName'] }
          : {}),
        ...(typeof payload['departureDate'] === 'string'
          ? { departureDate: payload['departureDate'] }
          : {}),
        ...(payload['totalAmount'] !== undefined
          ? { totalAmount: asString(payload['totalAmount']) }
          : {}),
        ...(payload['refundAmount'] !== undefined
          ? { refundAmount: asString(payload['refundAmount']) }
          : {}),
        ...(typeof payload['reason'] === 'string' ? { reason: payload['reason'] } : {}),
        ...(Array.isArray(payload['seats'])
          ? { seats: payload['seats'] as BookingTemplateData['seats'] }
          : {}),
        ...(Array.isArray(payload['passengers'])
          ? { passengers: payload['passengers'] as BookingTemplateData['passengers'] }
          : {}),
      };

      if (event === 'BOOKING_CONFIRMED') {
        await emailService.sendBookingConfirmedEmail(email, templateData);
      } else if (event === 'BOOKING_CANCELLED' || event === 'SCHEDULE_CANCELLED') {
        await emailService.sendBookingCancelledEmail(email, {
          ...templateData,
          reason: event === 'SCHEDULE_CANCELLED' ? 'schedule_cancelled' : (templateData.reason ?? 'user_cancelled'),
        });
      } else {
        await emailService.sendBookingFailedEmail(email, {
          ...templateData,
          reason: event === 'BOOKING_EXPIRED' ? 'booking_timeout' : (templateData.reason ?? 'payment_failed'),
        });
      }
      return;
    }

    case 'ISSUE_REFUND': {
      await paymentService.processIssueRefundJob(
        payload as unknown as paymentService.IssueRefundJobPayload,
      );
      return;
    }

    default:
      throw new Error(`Unknown job type: ${job.type}`);
  }
}

function formatJobError(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  if (typeof err === 'object' && err !== null) {
    const rec = err as { error?: { description?: unknown }; message?: unknown };
    if (typeof rec.error?.description === 'string') {
      return rec.error.description;
    }
    if (typeof rec.message === 'string') {
      return rec.message;
    }
    try {
      return JSON.stringify(err);
    } catch {
      return 'Unknown object error';
    }
  }
  return String(err);
}

function isNonRetryableError(err: unknown): boolean {
  if (typeof err === 'object' && err !== null && 'statusCode' in err) {
    const status = (err as { statusCode?: unknown }).statusCode;
    return status === 401 || status === 403;
  }
  return false;
}

async function runJobsPoll(): Promise<void> {
  if (isShuttingDown) {
    return;
  }

  let jobs: ClaimedJobRow[];
  try {
    jobs = await claimDueJobs();
  } catch (err) {
    logger.error({ err: err instanceof Error ? err.message : String(err) }, 'failed to claim jobs');
    return;
  }

  for (const job of jobs) {
    try {
      await dispatchJob(job);
      await prisma.job.update({
        where: { id: job.id },
        data: {
          status: JobStatus.COMPLETED,
          lockedAt: null,
          lockedBy: null,
          lastError: null,
        },
      });
    } catch (err) {
      const errorMessage = formatJobError(err);
      const nonRetryable = isNonRetryableError(err);
      const isDead = nonRetryable || job.attempts >= job.maxAttempts;
      const backoffSec = Math.min(2 ** job.attempts * 5, 300);

      await prisma.job.update({
        where: { id: job.id },
        data: {
          status: isDead ? JobStatus.DEAD : JobStatus.PENDING,
          lockedAt: null,
          lockedBy: null,
          lastError: errorMessage,
          ...(isDead ? {} : { runAt: new Date(Date.now() + backoffSec * 1000) }),
        },
      });

      logger.error(
        {
          jobId: job.id,
          type: job.type,
          attempts: job.attempts,
          maxAttempts: job.maxAttempts,
          isDead,
          nonRetryable,
          err: errorMessage,
        },
        isDead ? 'job moved to DEAD status' : 'job failed; scheduled retry',
      );
    }
  }
}

async function runBookingExpirySweep(): Promise<void> {
  if (isShuttingDown) {
    return;
  }

  const emittedEvents: Array<{ bookingId: string; userId: string; pnr: string }> = [];

  try {
    await prisma.$transaction(async (tx) => {
      const expiredBookings = await tx.$queryRaw<ExpiredBookingRow[]>`
        SELECT "id", "pnr", "userId", "scheduleId", "version"
        FROM "bookings"
        WHERE "status" = 'PAYMENT_PENDING'::"BookingStatus"
          AND "lockExpiresAt" IS NOT NULL
          AND "lockExpiresAt" <= NOW()
        ORDER BY "lockExpiresAt" ASC
        LIMIT ${EXPIRY_BATCH_SIZE}
        FOR UPDATE SKIP LOCKED
      `;

      if (expiredBookings.length === 0) {
        return;
      }

      logger.info({ count: expiredBookings.length }, 'expiring stale PAYMENT_PENDING bookings');

      for (const booking of expiredBookings) {
        const updated = await tx.booking.updateMany({
          where: {
            id: booking.id,
            version: booking.version,
            status: BookingStatus.PAYMENT_PENDING,
          },
          data: {
            status: BookingStatus.EXPIRED,
            failureReason: 'booking_timeout',
            lockExpiresAt: null,
            version: { increment: 1 },
          },
        });

        if (updated.count === 0) {
          continue;
        }

        const seats = await tx.bookingSeat.findMany({
          where: { bookingId: booking.id },
          select: { seatId: true },
        });

        await inventoryService.releaseSeats(tx, {
          scheduleId: booking.scheduleId,
          bookingId: booking.id,
          seatIds: seats.map((s) => s.seatId),
        });

        const user = await tx.user.findUnique({
          where: { id: booking.userId },
          select: { email: true, firstName: true },
        });

        if (user) {
          await tx.job.create({
            data: {
              type: 'SEND_BOOKING_EMAIL',
              payload: {
                event: 'BOOKING_EXPIRED',
                bookingId: booking.id,
                pnr: booking.pnr,
                email: user.email,
                firstName: user.firstName,
                reason: 'booking_timeout',
              },
            },
          });
        }

        emittedEvents.push({
          bookingId: booking.id,
          userId: booking.userId,
          pnr: booking.pnr,
        });
      }
    }, { maxWait: 5_000, timeout: 15_000 });
  } catch (err) {
    logger.error(
      { err: err instanceof Error ? err.message : String(err) },
      'booking expiry sweep failed',
    );
    return;
  }

  for (const evt of emittedEvents) {
    await bookingEvents.publish({
      bookingId: evt.bookingId,
      userId: evt.userId,
      pnr: evt.pnr,
      status: BookingStatus.EXPIRED,
      reason: 'booking_timeout',
      timestamp: new Date().toISOString(),
    });
  }
}

function startWorker(): void {
  logger.info(
    {
      workerId: WORKER_ID,
      env: env.NODE_ENV,
      jobPollIntervalMs: JOB_POLL_INTERVAL_MS,
      expirySweepIntervalMs: EXPIRY_SWEEP_INTERVAL_MS,
    },
    'background worker started (SKIP LOCKED jobs + expiry sweep)',
  );

  trackTask(runJobsPoll());
  trackTask(runBookingExpirySweep());

  jobTimer = setInterval(() => {
    trackTask(runJobsPoll());
  }, JOB_POLL_INTERVAL_MS);

  expiryTimer = setInterval(() => {
    trackTask(runBookingExpirySweep());
  }, EXPIRY_SWEEP_INTERVAL_MS);
}

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info({ signal, inFlight: activeTasks.size }, 'worker graceful shutdown initiated');

  if (jobTimer) {
    clearInterval(jobTimer);
    jobTimer = undefined;
  }
  if (expiryTimer) {
    clearInterval(expiryTimer);
    expiryTimer = undefined;
  }

  if (activeTasks.size > 0) {
    await Promise.allSettled([...activeTasks]);
  }

  try {
    await Promise.all([disconnectDatabase(), disconnectRedis()]);
    logger.info('worker stopped cleanly');
    process.exit(0);
  } catch (err) {
    logger.error({ err }, 'error while stopping worker');
    process.exit(1);
  }
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

startWorker();
