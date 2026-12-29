import { describe, expect, it } from 'vitest';
import {
  computeHmacSha256Hex,
  timingSafeHexEqual,
} from '../../src/modules/payment/gateways/payment.gateway.js';
import { RazorpayGateway } from '../../src/modules/payment/gateways/razorpay.gateway.js';

describe('timing-safe payment & webhook signature verification', () => {
  const keySecret = 'test_razorpay_key_secret_123456';
  const webhookSecret = 'test_razorpay_webhook_secret_654321';
  const gateway = new RazorpayGateway('rzp_test_dummy', keySecret, webhookSecret);

  it('validates matching hex digests and safely rejects mismatched lengths or invalid hex', () => {
    const expected = computeHmacSha256Hex('order_1|pay_1', keySecret);

    expect(timingSafeHexEqual(expected, expected)).toBe(true);
    expect(timingSafeHexEqual(expected, expected.slice(0, 10))).toBe(false);
    expect(timingSafeHexEqual(expected, expected + 'aa')).toBe(false);
    expect(timingSafeHexEqual(expected, '')).toBe(false);
    expect(timingSafeHexEqual(expected, 'z'.repeat(expected.length))).toBe(false);
    expect(timingSafeHexEqual('abc', 'abc')).toBe(false);
  });

  it('verifies payment signatures without throwing on mismatched length', () => {
    const orderId = 'order_test_123';
    const paymentId = 'pay_test_456';
    const validSig = computeHmacSha256Hex(`${orderId}|${paymentId}`, keySecret);

    expect(gateway.verifyPaymentSignature(orderId, paymentId, validSig)).toBe(true);
    expect(gateway.verifyPaymentSignature(orderId, paymentId, 'short_sig')).toBe(false);
    expect(gateway.verifyPaymentSignature(orderId, 'pay_tampered', validSig)).toBe(false);
  });

  it('verifies webhook signatures on raw Buffer bodies without throwing on mismatched length', () => {
    const rawBody = Buffer.from(JSON.stringify({ event: 'payment.captured' }), 'utf8');
    const validSig = computeHmacSha256Hex(rawBody, webhookSecret);

    expect(gateway.verifyWebhookSignature(rawBody, validSig)).toBe(true);
    expect(gateway.verifyWebhookSignature(rawBody, 'deadbeef')).toBe(false);
    expect(gateway.verifyWebhookSignature(Buffer.from('{}', 'utf8'), validSig)).toBe(false);
  });
});
