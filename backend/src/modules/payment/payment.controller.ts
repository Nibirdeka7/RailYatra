import {
  asyncHandler,
  BadRequestError,
  ERROR_CODES,
  getValidatedParams,
  UnauthorizedError,
} from '../../shared/index.js';
import type { PaymentOrderIdParams } from './payment.schemas.js';
import * as paymentService from './payment.service.js';

export const razorpayWebhook = asyncHandler(async (req, res) => {
  const signatureHeader = req.headers['x-razorpay-signature'];
  const signature = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;

  if (!signature || signature.trim().length === 0) {
    throw new BadRequestError('Missing x-razorpay-signature header', ERROR_CODES.WEBHOOK_VERIFICATION_FAILED);
  }

  if (!Buffer.isBuffer(req.body)) {
    throw new BadRequestError('Webhook expects raw JSON buffer body', ERROR_CODES.INVALID_JSON);
  }

  const eventIdHeaderRaw = req.headers['x-razorpay-event-id'];
  const eventIdHeader = Array.isArray(eventIdHeaderRaw) ? eventIdHeaderRaw[0] : eventIdHeaderRaw;

  const result = await paymentService.ingestRazorpayWebhook({
    rawBody: req.body,
    signature,
    ...(eventIdHeader ? { eventIdHeader } : {}),
    headers: req.headers,
    correlationId: req.correlationId,
  });

  // Only reached after durable DB write to webhook_inbox + jobs succeeds;
  // any DB failure throws and triggers a 500 so Razorpay retries safely.
  res.status(200).json({
    status: 'ok',
    ...result,
  });
});

export const getPaymentOrder = asyncHandler(async (req, res) => {
  if (!req.user?.id) {
    throw new UnauthorizedError('Authentication required', ERROR_CODES.UNAUTHORIZED);
  }

  const { paymentOrderId } = getValidatedParams<PaymentOrderIdParams>(req);
  const order = await paymentService.getPaymentOrderForUser(
    paymentOrderId,
    req.user.id,
    req.user.role === 'ADMIN',
  );

  res.status(200).json({
    success: true,
    data: order,
  });
});
