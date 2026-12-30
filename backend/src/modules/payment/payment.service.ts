import { createHash, randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../db/prisma.js';
import {
  BookingStatus,
  IdempotencyStatus,
  PaymentOrderStatus,
  Prisma,
  RefundStatus,
} from '../../generated/prisma/client.js';
import {
  BadRequestError,
  ConflictError,
  ERROR_CODES,
  NotFoundError,
} from '../../shared/errors.js';
import * as bookingRepo from '../booking/booking.repository.js';
import { bookingEvents } from '../booking/bookingEvents.js';
import * as inventoryService from '../inventory/inventory.service.js';
import { getPaymentGateway, isSandboxEnabled } from './gateways/gateway.factory.js';
import { SandboxGateway } from './gateways/sandbox.gateway.js';
import * as paymentRepo from './payment.repository.js';

export interface CreateOrderAndLinkInput {
  bookingId: string;
  amount: Prisma.Decimal;
  userId: string;
  idempotencyKey: string;
  expireAt: Date;
  description: string;
  customer?: {
    name?: string;
    email?: string;
  };
}

export interface CreateOrderAndLinkResult {
  paymentOrderId: string;
  gatewayOrderId: string;
  gatewayPaymentLinkId: string | null;
  gatewayPaymentLinkUrl: string | null;
  amount: string;
  currency: string;
  status: PaymentOrderStatus;
  gatewayProvider: string;
  keyId: string | null;
}

export async function createOrderAndLink(
  input: CreateOrderAndLinkInput,
): Promise<CreateOrderAndLinkResult> {
  if (input.amount.lte(0)) {
    throw new BadRequestError('Payment amount must be greater than zero', ERROR_CODES.VALIDATION_ERROR);
  }

  const eventKey = `payment-order:${input.idempotencyKey}`;
  const claim = await paymentRepo.claimIdempotencyKey(eventKey);
  if (!claim.claimed) {
    if (claim.record.status === IdempotencyStatus.COMPLETED && claim.record.response) {
      return claim.record.response as unknown as CreateOrderAndLinkResult;
    }
    throw new ConflictError(
      'Payment order creation is already in progress for this idempotency key',
      ERROR_CODES.STALE_STATE,
    );
  }

  try {
    const gateway = getPaymentGateway();
    const numericAmount = Number(input.amount.toString());
    const currency = 'INR';

    const orderResult = await gateway.createOrder(numericAmount, currency, input.bookingId, {
      bookingId: input.bookingId,
      userId: input.userId,
    });

    // Razorpay requires expire_by to be at least 15 minutes in the future.
    // The DB hold itself still expires strictly at BOOKING_TTL_SECONDS (10 min),
    // and any payment captured after lock expiry triggers an automatic late-capture refund.
    const expireByUnix = Math.max(
      Math.floor(input.expireAt.getTime() / 1000),
      Math.floor(Date.now() / 1000) + 16 * 60,
    );

    let paymentLinkId: string | null = null;
    let paymentLinkUrl: string | null = null;

    try {
      const linkResult = await gateway.createPaymentLink({
        amount: numericAmount,
        currency,
        referenceId: input.bookingId,
        description: input.description,
        expireByUnix,
        ...(input.customer ? { customer: input.customer } : {}),
        callbackUrl: `${env.FRONTEND_URL.replace(/\/$/, '')}/bookings/${encodeURIComponent(input.bookingId)}`,
      });
      paymentLinkId = linkResult.gatewayPaymentLinkId;
      paymentLinkUrl = linkResult.gatewayPaymentLinkUrl;
    } catch (linkErr) {
      logger.warn(
        {
          bookingId: input.bookingId,
          err: linkErr instanceof Error ? linkErr.message : String(linkErr),
        },
        'payment link creation failed; continuing with standard order checkout',
      );
    }

    const paymentOrder = await prisma.$transaction(async (tx) => {
      const created = await paymentRepo.createPaymentOrderRecord(
        {
          bookingId: input.bookingId,
          userId: input.userId,
          amount: input.amount,
          currency,
          idempotencyKey: input.idempotencyKey,
          gatewayProvider: gateway.providerName,
          gatewayOrderId: orderResult.gatewayOrderId,
          gatewayPaymentLinkId: paymentLinkId,
          gatewayPaymentLinkUrl: paymentLinkUrl,
        },
        tx,
      );

      await paymentRepo.createAuditLog(
        {
          paymentOrderId: created.id,
          action: 'ORDER_CREATED',
          gatewayResponse: orderResult.rawResponse as Prisma.InputJsonValue,
          metadata: {
            bookingId: input.bookingId,
            userId: input.userId,
            amount: input.amount.toString(),
            paymentLinkId,
          },
        },
        tx,
      );

      return created;
    });

    const response: CreateOrderAndLinkResult = {
      paymentOrderId: paymentOrder.id,
      gatewayOrderId: orderResult.gatewayOrderId,
      gatewayPaymentLinkId: paymentLinkId,
      gatewayPaymentLinkUrl: paymentLinkUrl,
      amount: paymentOrder.amount.toString(),
      currency: paymentOrder.currency,
      status: paymentOrder.status,
      gatewayProvider: paymentOrder.gatewayProvider,
      keyId: env.PAYMENT_GATEWAY === 'razorpay' ? (env.RAZORPAY_KEY_ID ?? null) : null,
    };

    await paymentRepo.completeIdempotencyKey(eventKey, response as unknown as Prisma.InputJsonValue);
    return response;
  } catch (err) {
    await paymentRepo.failIdempotencyKey(eventKey, {
      error: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}

export interface CapturePaymentOutcome {
  status:
    | 'confirmed'
    | 'late_capture_refund_queued'
    | 'already_processed'
    | 'stale_state'
    | 'invalid_state';
  bookingId: string;
  paymentOrderId: string;
}

/**
 * Shared atomic capture transition used by Path A (client verify), Path B (webhook job),
 * and non-prod sandbox capture. Guarantees late-capture protection!
 */
export async function capturePaymentAtomically(params: {
  paymentOrderId: string;
  gatewayPaymentId: string;
  gatewaySignature: string | null;
  auditAction: string;
  correlationId?: string;
}): Promise<CapturePaymentOutcome> {
  interface CaptureTxEvent {
    bookingId: string;
    userId: string;
    status: string;
    pnr?: string;
    reason?: string;
  }

  const { outcome, eventToEmit } = await prisma.$transaction(
    async (tx): Promise<{ outcome: CapturePaymentOutcome; eventToEmit: CaptureTxEvent | null }> => {
      const order = await tx.paymentOrder.findUnique({ where: { id: params.paymentOrderId } });
      if (!order) {
        throw new NotFoundError('Payment order not found', ERROR_CODES.NOT_FOUND);
      }

      if (order.status === PaymentOrderStatus.CAPTURED) {
        return {
          outcome: {
            status: 'already_processed',
            bookingId: order.bookingId,
            paymentOrderId: order.id,
          },
          eventToEmit: null,
        };
      }

      if (order.status !== PaymentOrderStatus.CREATED) {
        return {
          outcome: {
            status: 'invalid_state',
            bookingId: order.bookingId,
            paymentOrderId: order.id,
          },
          eventToEmit: null,
        };
      }

      const orderClaimed = await paymentRepo.casUpdatePaymentOrder(tx, {
        id: order.id,
        expectedStatus: PaymentOrderStatus.CREATED,
        expectedVersion: order.version,
        data: {
          status: PaymentOrderStatus.CAPTURED,
          gatewayPaymentId: params.gatewayPaymentId,
          gatewaySignature: params.gatewaySignature,
        },
      });

      if (!orderClaimed) {
        return {
          outcome: {
            status: 'stale_state',
            bookingId: order.bookingId,
            paymentOrderId: order.id,
          },
          eventToEmit: null,
        };
      }

      await paymentRepo.createAuditLog(
        {
          paymentOrderId: order.id,
          action: params.auditAction,
          metadata: { gatewayPaymentId: params.gatewayPaymentId },
        },
        tx,
      );

      const booking = await bookingRepo.findBookingById(order.bookingId, tx);
      if (!booking) {
        throw new NotFoundError('Linked booking not found', ERROR_CODES.BOOKING_NOT_FOUND);
      }

      const queueLateCaptureRefund = async (reason: string) => {
        await bookingRepo.enqueueJob(
          {
            type: 'ISSUE_REFUND',
            payload: {
              bookingId: booking.id,
              pnr: booking.pnr,
              paymentOrderId: order.id,
              amount: order.amount.toString(),
              currency: order.currency,
              reason,
              idempotencyKey: `${booking.id}-late-capture-refund`,
            },
            ...(params.correlationId ? { correlationId: params.correlationId } : {}),
          },
          tx,
        );
      };

      if (
        booking.status === BookingStatus.PAYMENT_PENDING &&
        booking.fromSeq !== null &&
        booking.toSeq !== null
      ) {
        const confirmResult = await inventoryService.confirmSeats(tx, {
          scheduleId: booking.scheduleId,
          seatIds: booking.seats.map((s) => s.seatId),
          userId: booking.userId,
          bookingId: booking.id,
          fromSeq: booking.fromSeq,
          toSeq: booking.toSeq,
        });

        if (confirmResult.allConfirmed) {
          const bookingConfirmed = await bookingRepo.casUpdateBooking(tx, {
            bookingId: booking.id,
            expectedVersion: booking.version,
            expectedStatuses: [BookingStatus.PAYMENT_PENDING],
            data: {
              status: BookingStatus.CONFIRMED,
              lockExpiresAt: null,
            },
          });

          if (bookingConfirmed) {
            await bookingRepo.enqueueJob(
              {
                type: 'SEND_BOOKING_EMAIL',
                payload: {
                  event: 'BOOKING_CONFIRMED',
                  bookingId: booking.id,
                  pnr: booking.pnr,
                  email: booking.user.email,
                  firstName: booking.user.firstName,
                  trainNumber: booking.trainNumber,
                  trainName: booking.trainName,
                  fromStationName: booking.fromStation?.name ?? null,
                  toStationName: booking.toStation?.name ?? null,
                  departureDate: booking.departureDate.toISOString().slice(0, 10),
                  totalAmount: booking.totalAmount.toString(),
                  seats: booking.seats.map((s) => ({
                    seatNumber: s.seatNumber,
                    seatType: s.seatType,
                    price: s.price.toString(),
                  })),
                  passengers: booking.passengers.map((p) => ({
                    name: p.name,
                    age: p.age,
                    gender: p.gender,
                  })),
                },
                ...(params.correlationId ? { correlationId: params.correlationId } : {}),
              },
              tx,
            );

            return {
              outcome: {
                status: 'confirmed',
                bookingId: booking.id,
                paymentOrderId: order.id,
              },
              eventToEmit: {
                bookingId: booking.id,
                userId: booking.userId,
                status: BookingStatus.CONFIRMED,
                pnr: booking.pnr,
              },
            };
          }
        }

        // Late capture: locks expired (or booking moved concurrently). Keep payment CAPTURED & auto-refund.
        await bookingRepo.casUpdateBooking(tx, {
          bookingId: booking.id,
          expectedVersion: booking.version,
          expectedStatuses: [BookingStatus.PAYMENT_PENDING],
          data: {
            status: BookingStatus.EXPIRED,
            failureReason: 'late_capture_after_lock_expiry',
            lockExpiresAt: null,
          },
        });
        await queueLateCaptureRefund('late_capture_after_lock_expiry');

        return {
          outcome: {
            status: 'late_capture_refund_queued',
            bookingId: booking.id,
            paymentOrderId: order.id,
          },
          eventToEmit: {
            bookingId: booking.id,
            userId: booking.userId,
            status: BookingStatus.EXPIRED,
            pnr: booking.pnr,
            reason: 'late_capture_after_lock_expiry',
          },
        };
      }

      // Booking already EXPIRED / CANCELLED / FAILED when payment captured — issue refund
      await queueLateCaptureRefund('late_capture_booking_inactive');
      return {
        outcome: {
          status: 'late_capture_refund_queued',
          bookingId: booking.id,
          paymentOrderId: order.id,
        },
        eventToEmit: {
          bookingId: booking.id,
          userId: booking.userId,
          status: booking.status,
          pnr: booking.pnr,
          reason: 'late_capture_booking_inactive',
        },
      };
    },
    { maxWait: 10_000, timeout: 20_000 },
  );

  if (eventToEmit) {
    await bookingEvents.publish({
      ...eventToEmit,
      timestamp: new Date().toISOString(),
    });
  }

  return outcome;
}

export async function failPaymentAtomically(params: {
  paymentOrderId: string;
  gatewayPaymentId?: string | null;
  reason: string;
  auditAction: string;
  correlationId?: string;
}): Promise<{ status: 'failed' | 'already_processed' | 'stale_state' | 'invalid_state' }> {
  interface FailTxEvent {
    bookingId: string;
    userId: string;
    status: string;
    pnr: string;
    reason: string;
  }

  const { outcome, eventToEmit } = await prisma.$transaction(
    async (
      tx,
    ): Promise<{
      outcome: { status: 'failed' | 'already_processed' | 'stale_state' | 'invalid_state' };
      eventToEmit: FailTxEvent | null;
    }> => {
      const order = await tx.paymentOrder.findUnique({ where: { id: params.paymentOrderId } });
      if (!order) {
        throw new NotFoundError('Payment order not found', ERROR_CODES.NOT_FOUND);
      }

      if (order.status === PaymentOrderStatus.FAILED) {
        return { outcome: { status: 'already_processed' }, eventToEmit: null };
      }
      if (order.status !== PaymentOrderStatus.CREATED) {
        return { outcome: { status: 'invalid_state' }, eventToEmit: null };
      }

      const claimed = await paymentRepo.casUpdatePaymentOrder(tx, {
        id: order.id,
        expectedStatus: PaymentOrderStatus.CREATED,
        expectedVersion: order.version,
        data: {
          status: PaymentOrderStatus.FAILED,
          ...(params.gatewayPaymentId ? { gatewayPaymentId: params.gatewayPaymentId } : {}),
          failureReason: params.reason,
        },
      });

      if (!claimed) {
        return { outcome: { status: 'stale_state' }, eventToEmit: null };
      }

      await paymentRepo.createAuditLog(
        {
          paymentOrderId: order.id,
          action: params.auditAction,
          metadata: { reason: params.reason, gatewayPaymentId: params.gatewayPaymentId ?? null },
        },
        tx,
      );

      let emitted: FailTxEvent | null = null;
      const booking = await bookingRepo.findBookingById(order.bookingId, tx);
      if (booking && booking.status === BookingStatus.PAYMENT_PENDING) {
        const bookingUpdated = await bookingRepo.casUpdateBooking(tx, {
          bookingId: booking.id,
          expectedVersion: booking.version,
          expectedStatuses: [BookingStatus.PAYMENT_PENDING],
          data: {
            status: BookingStatus.FAILED,
            failureReason: params.reason,
            lockExpiresAt: null,
          },
        });

        if (bookingUpdated) {
          await inventoryService.releaseSeats(tx, {
            scheduleId: booking.scheduleId,
            bookingId: booking.id,
            seatIds: booking.seats.map((s) => s.seatId),
          });

          await bookingRepo.enqueueJob(
            {
              type: 'SEND_BOOKING_EMAIL',
              payload: {
                event: 'BOOKING_FAILED',
                bookingId: booking.id,
                pnr: booking.pnr,
                email: booking.user.email,
                firstName: booking.user.firstName,
                reason: params.reason,
              },
              ...(params.correlationId ? { correlationId: params.correlationId } : {}),
            },
            tx,
          );

          emitted = {
            bookingId: booking.id,
            userId: booking.userId,
            status: BookingStatus.FAILED,
            pnr: booking.pnr,
            reason: params.reason,
          };
        }
      }

      return { outcome: { status: 'failed' }, eventToEmit: emitted };
    },
    { maxWait: 10_000, timeout: 20_000 },
  );

  if (eventToEmit) {
    await bookingEvents.publish({
      ...eventToEmit,
      timestamp: new Date().toISOString(),
    });
  }

  return outcome;
}

export async function verifyAndCaptureForBooking(
  bookingId: string,
  userId: string,
  input: { razorpayPaymentId: string; razorpaySignature: string },
  correlationId?: string,
) {
  const booking = await bookingRepo.findBookingById(bookingId);
  if (!booking || booking.userId !== userId) {
    throw new NotFoundError('Booking not found', ERROR_CODES.BOOKING_NOT_FOUND);
  }
  if (!booking.paymentOrderId) {
    throw new BadRequestError('Booking has no payment order', ERROR_CODES.STALE_STATE);
  }
  if (booking.status === BookingStatus.CONFIRMED) {
    return { bookingId: booking.id, status: 'CONFIRMED', message: 'Booking already confirmed' };
  }

  const paymentOrder = await paymentRepo.findPaymentOrderById(booking.paymentOrderId);
  if (!paymentOrder || !paymentOrder.gatewayOrderId) {
    throw new NotFoundError('Payment order not found', ERROR_CODES.NOT_FOUND);
  }

  const gateway = getPaymentGateway();
  const isValid = gateway.verifyPaymentSignature(
    paymentOrder.gatewayOrderId,
    input.razorpayPaymentId,
    input.razorpaySignature,
  );

  if (!isValid) {
    await paymentRepo.createAuditLog({
      paymentOrderId: paymentOrder.id,
      action: 'SIGNATURE_VERIFICATION_FAILED',
      metadata: { gatewayPaymentId: input.razorpayPaymentId },
    });
    throw new BadRequestError(
      'Payment signature verification failed',
      ERROR_CODES.PAYMENT_SIGNATURE_INVALID,
    );
  }

  return capturePaymentAtomically({
    paymentOrderId: paymentOrder.id,
    gatewayPaymentId: input.razorpayPaymentId,
    gatewaySignature: input.razorpaySignature,
    auditAction: 'PAYMENT_CAPTURED_VIA_VERIFY',
    ...(correlationId ? { correlationId } : {}),
  });
}

export async function sandboxPayForBooking(
  bookingId: string,
  userId: string,
  correlationId?: string,
) {
  if (!isSandboxEnabled()) {
    throw new NotFoundError('Route not found', ERROR_CODES.NOT_FOUND);
  }

  const gateway = getPaymentGateway();
  if (!(gateway instanceof SandboxGateway)) {
    throw new NotFoundError('Sandbox payments are only enabled when PAYMENT_GATEWAY=sandbox', ERROR_CODES.NOT_FOUND);
  }

  const booking = await bookingRepo.findBookingById(bookingId);
  if (!booking || booking.userId !== userId) {
    throw new NotFoundError('Booking not found', ERROR_CODES.BOOKING_NOT_FOUND);
  }
  if (!booking.paymentOrderId) {
    throw new BadRequestError('Booking has no payment order', ERROR_CODES.STALE_STATE);
  }

  const paymentOrder = await paymentRepo.findPaymentOrderById(booking.paymentOrderId);
  if (!paymentOrder || !paymentOrder.gatewayOrderId) {
    throw new NotFoundError('Payment order not found', ERROR_CODES.NOT_FOUND);
  }

  const fakePaymentId = `pay_sbx_${randomUUID().replaceAll('-', '').slice(0, 14)}`;
  const signature = gateway.signPayment(paymentOrder.gatewayOrderId, fakePaymentId);

  return capturePaymentAtomically({
    paymentOrderId: paymentOrder.id,
    gatewayPaymentId: fakePaymentId,
    gatewaySignature: signature,
    auditAction: 'SANDBOX_PAYMENT_CAPTURED',
    ...(correlationId ? { correlationId } : {}),
  });
}

export async function ingestRazorpayWebhook(params: {
  rawBody: Buffer;
  signature: string;
  eventIdHeader?: string;
  headers: Record<string, string | string[] | undefined>;
  correlationId?: string;
}) {
  const gateway = getPaymentGateway();
  const isValid = gateway.verifyWebhookSignature(params.rawBody, params.signature);
  if (!isValid) {
    throw new BadRequestError('Invalid webhook signature', ERROR_CODES.WEBHOOK_VERIFICATION_FAILED);
  }

  let parsedPayload: Record<string, unknown>;
  try {
    parsedPayload = JSON.parse(params.rawBody.toString('utf8')) as Record<string, unknown>;
  } catch {
    throw new BadRequestError('Invalid webhook JSON payload', ERROR_CODES.INVALID_JSON);
  }

  const eventType = typeof parsedPayload['event'] === 'string' ? parsedPayload['event'] : 'unknown';
  const externalEventId =
    params.eventIdHeader && params.eventIdHeader.trim().length > 0
      ? params.eventIdHeader.trim()
      : createHash('sha256').update(params.rawBody).digest('hex');

  const safeHeaders: Record<string, string> = {};
  for (const [key, value] of Object.entries(params.headers)) {
    if (key.startsWith('x-razorpay-') || key === 'content-type' || key === 'x-correlation-id') {
      safeHeaders[key] = Array.isArray(value) ? value.join(',') : (value ?? '');
    }
  }

  const result = await paymentRepo.ingestWebhookAndEnqueueJob({
    provider: gateway.providerName,
    externalEventId,
    eventType,
    rawPayload: parsedPayload as Prisma.InputJsonValue,
    headers: safeHeaders,
    ...(params.correlationId ? { correlationId: params.correlationId } : {}),
  });

  logger.info(
    { webhookInboxId: result.webhookInboxId, eventType, duplicate: result.duplicate },
    'webhook durably persisted to inbox',
  );

  return result;
}

export async function processWebhookInboxJob(
  webhookInboxId: string,
  correlationId?: string,
): Promise<void> {
  const inbox = await paymentRepo.findWebhookInboxById(webhookInboxId);
  if (!inbox) {
    logger.warn({ webhookInboxId }, 'webhook inbox record not found');
    return;
  }

  try {
    const payload = inbox.rawPayload as Record<string, unknown>;
    const eventType = inbox.eventType;
    const payloadInner = (payload['payload'] as Record<string, unknown> | undefined) ?? {};
    const paymentEntity = (payloadInner['payment'] as { entity?: Record<string, unknown> } | undefined)?.entity;
    const paymentLinkEntity = (
      payloadInner['payment_link'] as { entity?: Record<string, unknown> } | undefined
    )?.entity;
    const refundEntity = (payloadInner['refund'] as { entity?: Record<string, unknown> } | undefined)?.entity;

    if (eventType === 'payment.captured' && paymentEntity) {
      const gatewayOrderId =
        typeof paymentEntity['order_id'] === 'string' ? paymentEntity['order_id'] : null;
      const gatewayPaymentId =
        typeof paymentEntity['id'] === 'string' ? paymentEntity['id'] : null;
      if (gatewayOrderId && gatewayPaymentId) {
        const order = await paymentRepo.findPaymentOrderByGatewayOrderId(gatewayOrderId);
        if (order) {
          await capturePaymentAtomically({
            paymentOrderId: order.id,
            gatewayPaymentId,
            gatewaySignature: null,
            auditAction: 'WEBHOOK_PAYMENT_CAPTURED',
            ...(correlationId ? { correlationId } : {}),
          });
        }
      }
    } else if (eventType === 'payment_link.paid' && paymentLinkEntity) {
      const linkId = typeof paymentLinkEntity['id'] === 'string' ? paymentLinkEntity['id'] : null;
      const gatewayPaymentId =
        typeof paymentEntity?.['id'] === 'string'
          ? paymentEntity['id']
          : linkId
            ? `plink_paid_${linkId}`
            : null;
      if (linkId && gatewayPaymentId) {
        const order = await paymentRepo.findPaymentOrderByGatewayLinkId(linkId);
        if (order) {
          await capturePaymentAtomically({
            paymentOrderId: order.id,
            gatewayPaymentId,
            gatewaySignature: null,
            auditAction: 'WEBHOOK_PAYMENT_LINK_PAID',
            ...(correlationId ? { correlationId } : {}),
          });
        }
      }
    } else if (eventType === 'payment.failed' && paymentEntity) {
      const gatewayOrderId =
        typeof paymentEntity['order_id'] === 'string' ? paymentEntity['order_id'] : null;
      const gatewayPaymentId =
        typeof paymentEntity['id'] === 'string' ? paymentEntity['id'] : null;
      const reason =
        typeof paymentEntity['error_description'] === 'string'
          ? paymentEntity['error_description']
          : typeof paymentEntity['error_reason'] === 'string'
            ? paymentEntity['error_reason']
            : 'payment_failed';
      if (gatewayOrderId) {
        const order = await paymentRepo.findPaymentOrderByGatewayOrderId(gatewayOrderId);
        if (order) {
          await failPaymentAtomically({
            paymentOrderId: order.id,
            gatewayPaymentId,
            reason,
            auditAction: 'WEBHOOK_PAYMENT_FAILED',
            ...(correlationId ? { correlationId } : {}),
          });
        }
      }
    } else if (eventType === 'payment_link.expired' && paymentLinkEntity) {
      const linkId = typeof paymentLinkEntity['id'] === 'string' ? paymentLinkEntity['id'] : null;
      if (linkId) {
        const order = await paymentRepo.findPaymentOrderByGatewayLinkId(linkId);
        if (order) {
          await failPaymentAtomically({
            paymentOrderId: order.id,
            reason: 'payment_link_expired',
            auditAction: 'WEBHOOK_PAYMENT_LINK_EXPIRED',
            ...(correlationId ? { correlationId } : {}),
          });
        }
      }
    } else if (eventType === 'refund.processed' && refundEntity) {
      const gatewayRefundId = typeof refundEntity['id'] === 'string' ? refundEntity['id'] : null;
      if (gatewayRefundId) {
        const refund = await paymentRepo.findRefundByGatewayId(gatewayRefundId);
        if (refund) {
          await prisma.$transaction(async (tx) => {
            await paymentRepo.markRefundCompleted(refund.id, tx);
            const allRefunds = await paymentRepo.listRefundsForOrder(refund.paymentOrderId, tx);
            const parent = await tx.paymentOrder.findUnique({ where: { id: refund.paymentOrderId } });
            if (parent) {
              let totalRefunded = new Prisma.Decimal(0);
              for (const r of allRefunds) {
                if (r.status === RefundStatus.COMPLETED || r.id === refund.id) {
                  totalRefunded = totalRefunded.add(r.amount);
                }
              }
              const newStatus = totalRefunded.gte(parent.amount)
                ? PaymentOrderStatus.REFUNDED
                : PaymentOrderStatus.PARTIALLY_REFUNDED;

              await tx.paymentOrder.update({
                where: { id: parent.id },
                data: { status: newStatus, version: { increment: 1 } },
              });
            }
          });
        }
      }
    }

    await paymentRepo.markWebhookInboxProcessed(webhookInboxId);
  } catch (err) {
    await paymentRepo.markWebhookInboxFailed(
      webhookInboxId,
      err instanceof Error ? err.message : String(err),
    );
    throw err;
  }
}

export interface IssueRefundJobPayload {
  bookingId: string;
  paymentOrderId: string;
  amount: string;
  reason?: string;
  idempotencyKey?: string;
}

export async function processIssueRefundJob(payload: IssueRefundJobPayload): Promise<void> {
  const idempotencyKey =
    payload.idempotencyKey ?? `${payload.bookingId}-refund-${payload.paymentOrderId}`;

  const existingRefund = await paymentRepo.findRefundByIdempotencyKey(idempotencyKey);
  if (existingRefund) {
    logger.info({ idempotencyKey, refundId: existingRefund.id }, 'refund already processed; skipping');
    return;
  }

  const order = await paymentRepo.findPaymentOrderById(payload.paymentOrderId);
  if (!order) {
    logger.warn({ paymentOrderId: payload.paymentOrderId }, 'payment order not found for refund');
    return;
  }

  if (
    order.status !== PaymentOrderStatus.CAPTURED &&
    order.status !== PaymentOrderStatus.PARTIALLY_REFUNDED
  ) {
    logger.info({ paymentOrderId: order.id, status: order.status }, 'order not refundable; skipping');
    return;
  }

  if (!order.gatewayPaymentId) {
    logger.warn({ paymentOrderId: order.id }, 'missing gatewayPaymentId; cannot refund');
    return;
  }

  const refundAmount = new Prisma.Decimal(payload.amount);
  const gateway = getPaymentGateway();
  const gatewayResult = await gateway.initiateRefund(
    order.gatewayPaymentId,
    Number(refundAmount.toString()),
    {
      bookingId: payload.bookingId,
      reason: payload.reason ?? 'refund',
    },
  );

  await prisma.$transaction(async (tx) => {
    const refund = await paymentRepo.createRefundRecord(
      {
        paymentOrderId: order.id,
        amount: refundAmount,
        reason: payload.reason ?? null,
        status: RefundStatus.INITIATED,
        idempotencyKey,
        gatewayRefundId: gatewayResult.gatewayRefundId,
      },
      tx,
    );

    await tx.paymentOrder.update({
      where: { id: order.id },
      data: { status: PaymentOrderStatus.REFUND_INITIATED, version: { increment: 1 } },
    });

    await paymentRepo.createAuditLog(
      {
        paymentOrderId: order.id,
        action: 'REFUND_INITIATED',
        gatewayResponse: gatewayResult.rawResponse as Prisma.InputJsonValue,
        metadata: { refundId: refund.id, amount: refundAmount.toString(), reason: payload.reason ?? null },
      },
      tx,
    );
  });

  logger.info(
    { paymentOrderId: order.id, gatewayRefundId: gatewayResult.gatewayRefundId },
    'refund job completed',
  );
}

export async function getPaymentOrderForUser(
  paymentOrderId: string,
  userId: string,
  isAdmin: boolean,
) {
  const order = await paymentRepo.findPaymentOrderById(paymentOrderId);
  if (!order || (!isAdmin && order.userId !== userId)) {
    throw new NotFoundError('Payment order not found', ERROR_CODES.NOT_FOUND);
  }

  return order;
}
