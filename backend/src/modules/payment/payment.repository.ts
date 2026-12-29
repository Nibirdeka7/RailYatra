import { prisma } from '../../db/prisma.js';
import {
  IdempotencyStatus,
  PaymentOrderStatus,
  type Prisma,
  RefundStatus,
  WebhookStatus,
} from '../../generated/prisma/client.js';

export type DbClient = Prisma.TransactionClient | typeof prisma;

export interface IdempotencyRow {
  id: string;
  eventKey: string;
  status: IdempotencyStatus;
  response: Prisma.JsonValue | null;
  lockedAt: Date | null;
  processedAt: Date;
}

/**
 * Atomically claims an idempotency key via `INSERT ... ON CONFLICT DO NOTHING`.
 * Returns `{ claimed: true, record }` when this caller won ownership, or
 * `{ claimed: false, record }` with the existing record otherwise.
 */
export async function claimIdempotencyKey(
  eventKey: string,
  db: DbClient = prisma,
): Promise<{ claimed: boolean; record: IdempotencyRow }> {
  const inserted = await db.$queryRaw<IdempotencyRow[]>`
    INSERT INTO "idempotency_records" ("id", "eventKey", "status", "lockedAt", "processedAt")
    VALUES (gen_random_uuid()::text, ${eventKey}, 'IN_PROGRESS'::"IdempotencyStatus", NOW(), NOW())
    ON CONFLICT ("eventKey") DO NOTHING
    RETURNING "id", "eventKey", "status", "response", "lockedAt", "processedAt"
  `;

  if (inserted[0]) {
    return { claimed: true, record: inserted[0] };
  }

  const existing = await db.idempotencyRecord.findUniqueOrThrow({ where: { eventKey } });
  return { claimed: false, record: existing };
}

export async function completeIdempotencyKey(
  eventKey: string,
  response: Prisma.InputJsonValue,
  db: DbClient = prisma,
): Promise<void> {
  await db.idempotencyRecord.update({
    where: { eventKey },
    data: {
      status: IdempotencyStatus.COMPLETED,
      response,
      processedAt: new Date(),
    },
  });
}

export async function failIdempotencyKey(
  eventKey: string,
  response?: Prisma.InputJsonValue,
  db: DbClient = prisma,
): Promise<void> {
  await db.idempotencyRecord.updateMany({
    where: { eventKey },
    data: {
      status: IdempotencyStatus.FAILED,
      ...(response !== undefined ? { response } : {}),
      processedAt: new Date(),
    },
  });
}

export async function createPaymentOrderRecord(
  data: {
    bookingId: string;
    userId: string;
    amount: Prisma.Decimal;
    currency: string;
    idempotencyKey: string;
    gatewayProvider: string;
    gatewayOrderId: string;
    gatewayPaymentLinkId?: string | null;
    gatewayPaymentLinkUrl?: string | null;
  },
  db: DbClient = prisma,
) {
  return db.paymentOrder.create({
    data: {
      bookingId: data.bookingId,
      userId: data.userId,
      amount: data.amount,
      currency: data.currency,
      status: PaymentOrderStatus.CREATED,
      idempotencyKey: data.idempotencyKey,
      gatewayProvider: data.gatewayProvider,
      gatewayOrderId: data.gatewayOrderId,
      gatewayPaymentLinkId: data.gatewayPaymentLinkId ?? null,
      gatewayPaymentLinkUrl: data.gatewayPaymentLinkUrl ?? null,
    },
  });
}

export async function findPaymentOrderById(id: string, db: DbClient = prisma) {
  return db.paymentOrder.findUnique({
    where: { id },
    include: {
      auditLogs: { orderBy: { createdAt: 'desc' } },
      refunds: { orderBy: { createdAt: 'desc' } },
    },
  });
}

export async function findPaymentOrderByGatewayOrderId(
  gatewayOrderId: string,
  db: DbClient = prisma,
) {
  return db.paymentOrder.findUnique({ where: { gatewayOrderId } });
}

export async function findPaymentOrderByGatewayLinkId(
  gatewayPaymentLinkId: string,
  db: DbClient = prisma,
) {
  return db.paymentOrder.findUnique({ where: { gatewayPaymentLinkId } });
}

export async function casUpdatePaymentOrder(
  tx: Prisma.TransactionClient,
  params: {
    id: string;
    expectedStatus: PaymentOrderStatus;
    expectedVersion: number;
    data: Omit<Prisma.PaymentOrderUpdateManyMutationInput, 'version'>;
  },
): Promise<boolean> {
  const result = await tx.paymentOrder.updateMany({
    where: {
      id: params.id,
      status: params.expectedStatus,
      version: params.expectedVersion,
    },
    data: {
      ...params.data,
      version: { increment: 1 },
    },
  });
  return result.count === 1;
}

export async function createAuditLog(
  data: {
    paymentOrderId: string;
    action: string;
    gatewayResponse?: Prisma.InputJsonValue;
    metadata?: Prisma.InputJsonValue;
  },
  db: DbClient = prisma,
) {
  return db.paymentAuditLog.create({ data });
}

export async function createRefundRecord(
  data: {
    paymentOrderId: string;
    amount: Prisma.Decimal;
    reason: string | null;
    status: RefundStatus;
    idempotencyKey: string;
    gatewayRefundId: string;
  },
  db: DbClient = prisma,
) {
  return db.refund.create({ data });
}

export async function findRefundByIdempotencyKey(idempotencyKey: string, db: DbClient = prisma) {
  return db.refund.findUnique({ where: { idempotencyKey } });
}

export async function findRefundByGatewayId(gatewayRefundId: string, db: DbClient = prisma) {
  return db.refund.findUnique({ where: { gatewayRefundId } });
}

export async function listRefundsForOrder(paymentOrderId: string, db: DbClient = prisma) {
  return db.refund.findMany({ where: { paymentOrderId } });
}

export async function markRefundCompleted(refundId: string, db: DbClient = prisma) {
  return db.refund.update({
    where: { id: refundId },
    data: { status: RefundStatus.COMPLETED },
  });
}

export async function ingestWebhookAndEnqueueJob(params: {
  provider: string;
  externalEventId: string;
  eventType: string;
  rawPayload: Prisma.InputJsonValue;
  headers: Prisma.InputJsonValue;
  correlationId?: string;
}): Promise<{ duplicate: boolean; webhookInboxId: string }> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.webhookInbox.findUnique({
      where: { externalEventId: params.externalEventId },
      select: { id: true },
    });

    if (existing) {
      return { duplicate: true, webhookInboxId: existing.id };
    }

    const inbox = await tx.webhookInbox.create({
      data: {
        provider: params.provider,
        externalEventId: params.externalEventId,
        eventType: params.eventType,
        rawPayload: params.rawPayload,
        headers: params.headers,
        status: WebhookStatus.PENDING,
      },
    });

    await tx.job.create({
      data: {
        type: 'PROCESS_WEBHOOK',
        payload: {
          webhookInboxId: inbox.id,
        },
        ...(params.correlationId ? { correlationId: params.correlationId } : {}),
      },
    });

    return { duplicate: false, webhookInboxId: inbox.id };
  });
}

export async function findWebhookInboxById(id: string, db: DbClient = prisma) {
  return db.webhookInbox.findUnique({ where: { id } });
}

export async function markWebhookInboxProcessed(id: string, db: DbClient = prisma) {
  return db.webhookInbox.update({
    where: { id },
    data: { status: WebhookStatus.PROCESSED, processedAt: new Date(), error: null },
  });
}

export async function markWebhookInboxFailed(id: string, error: string, db: DbClient = prisma) {
  return db.webhookInbox.update({
    where: { id },
    data: { status: WebhookStatus.FAILED, processedAt: new Date(), error },
  });
}
