import Razorpay from 'razorpay';
import { logger } from '../../../config/logger.js';
import { BadRequestError, ERROR_CODES } from '../../../shared/errors.js';
import {
  computeHmacSha256Hex,
  timingSafeHexEqual,
  toSubunits,
  type CreateOrderResult,
  type CreatePaymentLinkParams,
  type CreatePaymentLinkResult,
  type FetchPaymentResult,
  type FetchRefundResult,
  type InitiateRefundResult,
  type PaymentGateway,
} from './payment.gateway.js';

function extractRazorpayErrorMessage(err: unknown): string {
  if (typeof err === 'object' && err !== null) {
    const record = err as { error?: { description?: unknown }; message?: unknown };
    if (typeof record.error?.description === 'string') {
      return record.error.description;
    }
    if (typeof record.message === 'string') {
      return record.message;
    }
  }
  return err instanceof Error ? err.message : String(err);
}

export class RazorpayGateway implements PaymentGateway {
  public readonly providerName = 'razorpay';
  private readonly keySecret: string;
  private readonly webhookSecret: string;
  private readonly client: Razorpay;

  constructor(keyId: string, keySecret: string, webhookSecret: string) {
    this.keySecret = keySecret;
    this.webhookSecret = webhookSecret;
    this.client = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });
  }

  async createOrder(
    amount: number,
    currency: string,
    receipt: string,
    notes: Record<string, string> = {},
  ): Promise<CreateOrderResult> {
    try {
      const order = await this.client.orders.create({
        amount: toSubunits(amount),
        currency,
        receipt,
        notes,
      });

      logger.info({ gatewayOrderId: order.id, receipt, amount }, 'razorpay order created');

      return {
        gatewayOrderId: order.id,
        amount: Number(order.amount) / 100,
        currency: order.currency,
        receipt: order.receipt ?? receipt,
        rawResponse: order,
      };
    } catch (err) {
      const description = extractRazorpayErrorMessage(err);
      logger.error({ description, receipt }, 'razorpay createOrder failed');
      throw new BadRequestError(
        `Payment gateway error: ${description}`,
        ERROR_CODES.PAYMENT_FAILED,
      );
    }
  }

  async createPaymentLink(params: CreatePaymentLinkParams): Promise<CreatePaymentLinkResult> {
    try {
      const link = await this.client.paymentLink.create({
        amount: toSubunits(params.amount),
        currency: params.currency,
        reference_id: params.referenceId,
        description: params.description,
        expire_by: params.expireByUnix,
        customer: {
          ...(params.customer?.name ? { name: params.customer.name } : {}),
          ...(params.customer?.email ? { email: params.customer.email } : {}),
        },
        ...(params.callbackUrl
          ? {
              callback_url: params.callbackUrl,
              callback_method: 'get',
            }
          : {}),
      });

      logger.info(
        { gatewayPaymentLinkId: link.id, referenceId: params.referenceId },
        'razorpay payment link created',
      );

      return {
        gatewayPaymentLinkId: link.id,
        gatewayPaymentLinkUrl: link.short_url,
        rawResponse: link,
      };
    } catch (err) {
      const description = extractRazorpayErrorMessage(err);
      logger.error({ description, referenceId: params.referenceId }, 'razorpay createPaymentLink failed');
      throw new BadRequestError(
        `Payment link error: ${description}`,
        ERROR_CODES.PAYMENT_FAILED,
      );
    }
  }

  verifyPaymentSignature(orderId: string, paymentId: string, signature: string): boolean {
    const expected = computeHmacSha256Hex(`${orderId}|${paymentId}`, this.keySecret);
    return timingSafeHexEqual(expected, signature);
  }

  verifyWebhookSignature(rawBody: string | Buffer, signature: string): boolean {
    const expected = computeHmacSha256Hex(rawBody, this.webhookSecret);
    return timingSafeHexEqual(expected, signature);
  }

  async fetchPayment(paymentId: string): Promise<FetchPaymentResult> {
    try {
      const payment = await this.client.payments.fetch(paymentId);
      return {
        status: payment.status,
        amount: Number(payment.amount) / 100,
        method: payment.method,
        rawResponse: payment,
      };
    } catch (err) {
      const description = extractRazorpayErrorMessage(err);
      logger.error({ description, paymentId }, 'razorpay fetchPayment failed');
      throw new BadRequestError(`Payment fetch error: ${description}`, ERROR_CODES.PAYMENT_FAILED);
    }
  }

  async initiateRefund(
    paymentId: string,
    amount: number,
    notes: Record<string, string> = {},
  ): Promise<InitiateRefundResult> {
    try {
      const refund = await this.client.payments.refund(paymentId, {
        amount: toSubunits(amount),
        notes,
      });

      logger.info({ gatewayRefundId: refund.id, paymentId, amount }, 'razorpay refund initiated');

      return {
        gatewayRefundId: refund.id,
        status: refund.status,
        amount: Number(refund.amount ?? 0) / 100,
        rawResponse: refund,
      };
    } catch (err) {
      const description = extractRazorpayErrorMessage(err);
      logger.error({ description, paymentId, amount }, 'razorpay initiateRefund failed');
      throw new BadRequestError(`Refund error: ${description}`, ERROR_CODES.PAYMENT_FAILED);
    }
  }

  async fetchRefund(paymentId: string, refundId: string): Promise<FetchRefundResult> {
    try {
      const refund = await this.client.payments.fetchRefund(paymentId, refundId);
      return {
        status: refund.status,
        amount: Number(refund.amount ?? 0) / 100,
        rawResponse: refund,
      };
    } catch (err) {
      const description = extractRazorpayErrorMessage(err);
      logger.error({ description, paymentId, refundId }, 'razorpay fetchRefund failed');
      throw new BadRequestError(`Refund fetch error: ${description}`, ERROR_CODES.PAYMENT_FAILED);
    }
  }
}
