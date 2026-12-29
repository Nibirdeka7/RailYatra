import { env } from '../../../config/env.js';
import { ERROR_CODES, ForbiddenError, ServiceUnavailableError } from '../../../shared/errors.js';
import type { PaymentGateway } from './payment.gateway.js';
import { RazorpayGateway } from './razorpay.gateway.js';
import { SandboxGateway } from './sandbox.gateway.js';

let cachedGateway: PaymentGateway | null = null;

export function isSandboxEnabled(): boolean {
  return env.NODE_ENV !== 'production' && env.ALLOW_SANDBOX_PAYMENT;
}

export function getPaymentGateway(): PaymentGateway {
  if (cachedGateway) {
    return cachedGateway;
  }

  if (env.PAYMENT_GATEWAY === 'razorpay') {
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET || !env.RAZORPAY_WEBHOOK_SECRET) {
      throw new ServiceUnavailableError(
        'Razorpay credentials are not configured',
        ERROR_CODES.SERVICE_UNAVAILABLE,
      );
    }
    cachedGateway = new RazorpayGateway(
      env.RAZORPAY_KEY_ID,
      env.RAZORPAY_KEY_SECRET,
      env.RAZORPAY_WEBHOOK_SECRET,
    );
    return cachedGateway;
  }

  if (!isSandboxEnabled()) {
    throw new ForbiddenError(
      'Sandbox payment gateway is disabled. Set ALLOW_SANDBOX_PAYMENT=true in non-production environments.',
      ERROR_CODES.FORBIDDEN,
    );
  }

  // Derive sandbox HMAC signing secret from already-validated server secret (never hardcoded).
  const signingSecret = env.RAZORPAY_WEBHOOK_SECRET ?? env.JWT_REFRESH_SECRET;
  cachedGateway = new SandboxGateway(signingSecret);
  return cachedGateway;
}

export function resetPaymentGatewayCache(): void {
  cachedGateway = null;
}
