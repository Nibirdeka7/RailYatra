import type { Request } from 'express';
import {
  asyncHandler,
  ERROR_CODES,
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
  UnauthorizedError,
} from '../../shared/index.js';
import * as paymentService from '../payment/payment.service.js';
import type {
  BookingIdParams,
  BookingPayloadInput,
  CreateBookingInput,
  ListBookingsQuery,
  VerifyPaymentInput,
} from './booking.schemas.js';
import * as bookingService from './booking.service.js';

function getUserId(req: Request): string {
  if (!req.user?.id) {
    throw new UnauthorizedError('Authentication required', ERROR_CODES.UNAUTHORIZED);
  }
  return req.user.id;
}

export const previewBooking = asyncHandler(async (req, res) => {
  const userId = getUserId(req);
  const body = getValidatedBody<BookingPayloadInput>(req);
  const data = await bookingService.previewBooking(userId, body);

  res.status(200).json({
    success: true,
    data,
  });
});

export const createBooking = asyncHandler(async (req, res) => {
  const userId = getUserId(req);
  const body = getValidatedBody<CreateBookingInput>(req);
  const data = await bookingService.createBooking(userId, body, {
    correlationId: req.correlationId,
  });

  res.status(201).json({
    success: true,
    message: 'Booking created and seats held',
    data,
  });
});

export const listBookings = asyncHandler(async (req, res) => {
  const userId = getUserId(req);
  const query = getValidatedQuery<ListBookingsQuery>(req);
  const data = await bookingService.listUserBookings(userId, query);

  res.status(200).json({
    success: true,
    ...data,
  });
});

export const getBooking = asyncHandler(async (req, res) => {
  const userId = getUserId(req);
  const { bookingId } = getValidatedParams<BookingIdParams>(req);
  const data = await bookingService.getBooking(bookingId, userId);

  res.status(200).json({
    success: true,
    data,
  });
});

export const cancelBooking = asyncHandler(async (req, res) => {
  const userId = getUserId(req);
  const { bookingId } = getValidatedParams<BookingIdParams>(req);
  const data = await bookingService.cancelBooking(bookingId, userId, req.correlationId);

  res.status(200).json({
    success: true,
    message: 'Booking cancelled',
    data,
  });
});

export const verifyPayment = asyncHandler(async (req, res) => {
  const userId = getUserId(req);
  const { bookingId } = getValidatedParams<BookingIdParams>(req);
  const body = getValidatedBody<VerifyPaymentInput>(req);
  const data = await paymentService.verifyAndCaptureForBooking(
    bookingId,
    userId,
    body,
    req.correlationId,
  );

  res.status(200).json({
    success: true,
    data,
  });
});

export const sandboxPay = asyncHandler(async (req, res) => {
  const userId = getUserId(req);
  const { bookingId } = getValidatedParams<BookingIdParams>(req);
  const data = await paymentService.sandboxPayForBooking(bookingId, userId, req.correlationId);

  res.status(200).json({
    success: true,
    data,
  });
});
