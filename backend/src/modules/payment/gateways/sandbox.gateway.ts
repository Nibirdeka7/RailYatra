import { randomUUID } from 'node:crypto';
import { env } from '../../../config/env.js';
import {
  computeHmacSha256Hex,
  timingSafeHexEqual,
  type CreateOrderResult,
  type CreatePaymentLinkParams,
  type CreatePaymentLinkResult,
  type FetchPaymentResult,
  type FetchRefundResult,
  type InitiateRefundResult,
  type PaymentGateway,
} from './payment.gateway.js';

/**
 * Non-production sandbox gateway used for local dev and automated evals.
 * Strictly blocked when `NODE_ENV === 'production'` or `ALLOW_SANDBOX_PAYMENT !== true`.
 */
export class SandboxGateway implements PaymentGateway {
  public readonly providerName = 'sandbox';
  private readonly signingSecret: string;

  constructor(signingSecret: string) {
    if (env.NODE_ENV === 'production' || !env.ALLOW_SANDBOX_PAYMENT) {
      throw new Error('SandboxGateway is strictly disabled in this environment');
    }
    this.signingSecret = signingSecret;
  }

  signPayment(orderId: string, paymentId: string): string {
    return computeHmacSha256Hex(`${orderId}|${paymentId}`, this.signingSecret);
  }

  signWebhook(rawBody: string | Buffer): string {
    return computeHmacSha256Hex(rawBody, this.signingSecret);
  }

  createOrder(
    amount: number,
    currency: string,
    receipt: string,
    notes: Record<string, string> = {},
  ): Promise<CreateOrderResult> {
    const gatewayOrderId = `order_sbx_${randomUUID().replaceAll('-', '').slice(0, 14)}`;
    return Promise.resolve({
      gatewayOrderId,
      amount,
      currency,
      receipt,
      rawResponse: { id: gatewayOrderId, amount: Math.round(amount * 100), currency, receipt, notes, sandbox: true },
    });
  }

  createPaymentLink(params: CreatePaymentLinkParams): Promise<CreatePaymentLinkResult> {
    const gatewayPaymentLinkId = `plink_sbx_${randomUUID().replaceAll('-', '').slice(0, 14)}`;
    const base = env.FRONTEND_URL.replace(/\/$/, '');
    const gatewayPaymentLinkUrl = `${base}/bookings/${encodeURIComponent(params.referenceId)}?sandboxPay=1`;

    return Promise.resolve({
      gatewayPaymentLinkId,
      gatewayPaymentLinkUrl,
      rawResponse: {
        id: gatewayPaymentLinkId,
        short_url: gatewayPaymentLinkUrl,
        expire_by: params.expireByUnix,
        sandbox: true,
      },
    });
  }

  verifyPaymentSignature(orderId: string, paymentId: string, signature: string): boolean {
    const expected = this.signPayment(orderId, paymentId);
    return timingSafeHexEqual(expected, signature);
  }

  verifyWebhookSignature(rawBody: string | Buffer, signature: string): boolean {
    const expected = this.signWebhook(rawBody);
    return timingSafeHexEqual(expected, signature);
  }

  fetchPayment(paymentId: string): Promise<FetchPaymentResult> {
    return Promise.resolve({
      status: 'captured',
      amount: 0,
      method: 'sandbox',
      rawResponse: { id: paymentId, status: 'captured', sandbox: true },
    });
  }

  initiateRefund(
    paymentId: string,
    amount: number,
    notes: Record<string, string> = {},
  ): Promise<InitiateRefundResult> {
    const gatewayRefundId = `rfnd_sbx_${randomUUID().replaceAll('-', '').slice(0, 14)}`;
    return Promise.resolve({
      gatewayRefundId,
      status: 'processed',
      amount,
      rawResponse: {
        id: gatewayRefundId,
        payment_id: paymentId,
        amount: Math.round(amount * 100),
        status: 'processed',
        notes,
        sandbox: true,
      },
    });
  }

  fetchRefund(_paymentId: string, refundId: string): Promise<FetchRefundResult> {
    return Promise.resolve({
      status: 'processed',
      amount: 0,
      rawResponse: { id: refundId, status: 'processed', sandbox: true },
    });
  }
}
