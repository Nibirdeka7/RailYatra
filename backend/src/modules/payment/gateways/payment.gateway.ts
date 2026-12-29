import { createHmac, timingSafeEqual } from 'node:crypto';

export interface CreateOrderResult {
  gatewayOrderId: string;
  amount: number;
  currency: string;
  receipt: string;
  rawResponse: unknown;
}

export interface CreatePaymentLinkParams {
  amount: number;
  currency: string;
  referenceId: string;
  description: string;
  expireByUnix: number;
  customer?: {
    name?: string;
    email?: string;
  };
  callbackUrl?: string;
}

export interface CreatePaymentLinkResult {
  gatewayPaymentLinkId: string;
  gatewayPaymentLinkUrl: string;
  rawResponse: unknown;
}

export interface FetchPaymentResult {
  status: string;
  amount: number;
  method: string;
  rawResponse: unknown;
}

export interface InitiateRefundResult {
  gatewayRefundId: string;
  status: string;
  amount: number;
  rawResponse: unknown;
}

export interface FetchRefundResult {
  status: string;
  amount: number;
  rawResponse: unknown;
}

export interface PaymentGateway {
  readonly providerName: string;
  createOrder(
    amount: number,
    currency: string,
    receipt: string,
    notes?: Record<string, string>,
  ): Promise<CreateOrderResult>;
  createPaymentLink(params: CreatePaymentLinkParams): Promise<CreatePaymentLinkResult>;
  verifyPaymentSignature(orderId: string, paymentId: string, signature: string): boolean;
  verifyWebhookSignature(rawBody: string | Buffer, signature: string): boolean;
  fetchPayment(paymentId: string): Promise<FetchPaymentResult>;
  initiateRefund(
    paymentId: string,
    amount: number,
    notes?: Record<string, string>,
  ): Promise<InitiateRefundResult>;
  fetchRefund(paymentId: string, refundId: string): Promise<FetchRefundResult>;
}

const HEX_PATTERN = /^[0-9a-fA-F]+$/;

/**
 * Timing-safe hex HMAC digest comparison that validates length and hex format
 * beforehand so malformed or mismatched signatures return `false` cleanly instead
 * of throwing `RangeError` from `crypto.timingSafeEqual`.
 */
export function timingSafeHexEqual(expectedHex: string, providedHex: string): boolean {
  if (
    expectedHex.length === 0 ||
    providedHex.length === 0 ||
    expectedHex.length !== providedHex.length ||
    expectedHex.length % 2 !== 0 ||
    !HEX_PATTERN.test(expectedHex) ||
    !HEX_PATTERN.test(providedHex)
  ) {
    return false;
  }

  try {
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const providedBuf = Buffer.from(providedHex, 'hex');
    if (expectedBuf.length !== providedBuf.length) {
      return false;
    }
    return timingSafeEqual(expectedBuf, providedBuf);
  } catch {
    return false;
  }
}

export function computeHmacSha256Hex(payload: string | Buffer, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

export function toSubunits(amount: number): number {
  return Math.round(amount * 100);
}
