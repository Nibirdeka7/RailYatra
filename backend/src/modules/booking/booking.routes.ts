import { Router } from 'express';
import { requireAuth, userRouteRateLimit, validate } from '../../shared/index.js';
import * as bookingController from './booking.controller.js';
import {
  bookingIdParamsSchema,
  bookingPayloadSchema,
  createBookingSchema,
  listBookingsQuerySchema,
  verifyPaymentSchema,
} from './booking.schemas.js';

export const bookingRouter = Router();

bookingRouter.use(requireAuth);

bookingRouter.post(
  '/preview',
  userRouteRateLimit({ max: 60, windowMs: 15 * 60 * 1000, keyPrefix: 'booking-preview' }),
  validate({ body: bookingPayloadSchema }),
  bookingController.previewBooking,
);

bookingRouter.post(
  '/',
  userRouteRateLimit({ max: 20, windowMs: 15 * 60 * 1000, keyPrefix: 'booking-create' }),
  validate({ body: createBookingSchema }),
  bookingController.createBooking,
);

bookingRouter.get(
  '/',
  userRouteRateLimit({ max: 120, windowMs: 15 * 60 * 1000, keyPrefix: 'booking-list' }),
  validate({ query: listBookingsQuerySchema }),
  bookingController.listBookings,
);

bookingRouter.get(
  '/:bookingId',
  userRouteRateLimit({ max: 120, windowMs: 15 * 60 * 1000, keyPrefix: 'booking-get' }),
  validate({ params: bookingIdParamsSchema }),
  bookingController.getBooking,
);

bookingRouter.post(
  '/:bookingId/cancel',
  userRouteRateLimit({ max: 20, windowMs: 15 * 60 * 1000, keyPrefix: 'booking-cancel' }),
  validate({ params: bookingIdParamsSchema }),
  bookingController.cancelBooking,
);

bookingRouter.post(
  '/:bookingId/verify-payment',
  userRouteRateLimit({ max: 30, windowMs: 15 * 60 * 1000, keyPrefix: 'booking-verify' }),
  validate({ params: bookingIdParamsSchema, body: verifyPaymentSchema }),
  bookingController.verifyPayment,
);

bookingRouter.post(
  '/:bookingId/sandbox-pay',
  userRouteRateLimit({ max: 30, windowMs: 15 * 60 * 1000, keyPrefix: 'booking-sandbox-pay' }),
  validate({ params: bookingIdParamsSchema }),
  bookingController.sandboxPay,
);

bookingRouter.get(
  '/:bookingId/events',
  userRouteRateLimit({ max: 60, windowMs: 15 * 60 * 1000, keyPrefix: 'booking-events' }),
  validate({ params: bookingIdParamsSchema }),
  bookingController.streamBookingEvents,
);
