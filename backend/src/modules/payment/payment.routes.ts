import express, { Router } from 'express';
import { requireAuth, userRouteRateLimit, validate } from '../../shared/index.js';
import * as paymentController from './payment.controller.js';
import { paymentOrderIdParamsSchema } from './payment.schemas.js';

/**
 * Webhook router mounted BEFORE `express.json()` in `server.ts` so `express.raw`
 * preserves the exact bytes needed for Razorpay HMAC signature verification.
 */
export const paymentWebhookRouter = Router();

paymentWebhookRouter.post(
  '/webhooks/razorpay',
  express.raw({ type: 'application/json', limit: '2mb' }),
  paymentController.razorpayWebhook,
);

export const paymentRouter = Router();

paymentRouter.get(
  '/orders/:paymentOrderId',
  requireAuth,
  userRouteRateLimit({ max: 60, windowMs: 15 * 60 * 1000, keyPrefix: 'payment-get' }),
  validate({ params: paymentOrderIdParamsSchema }),
  paymentController.getPaymentOrder,
);
