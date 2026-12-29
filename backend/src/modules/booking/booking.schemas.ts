import { z } from 'zod/v4';
import { BookingStatus } from '../../generated/prisma/client.js';

export const MAX_SEATS_PER_BOOKING = 6;

export const passengerInputSchema = z.object({
  name: z.string().trim().min(1, { error: 'Passenger name is required' }).max(100),
  age: z.coerce.number().int().min(1, { error: 'Age must be between 1 and 120' }).max(120),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
});

export const bookingPayloadSchema = z
  .object({
    scheduleId: z.uuid({ error: 'Invalid scheduleId' }),
    fromStationId: z.uuid({ error: 'Invalid fromStationId' }),
    toStationId: z.uuid({ error: 'Invalid toStationId' }),
    seatIds: z
      .array(z.uuid({ error: 'Invalid seatId' }))
      .min(1, { error: 'At least 1 seat must be selected' })
      .max(MAX_SEATS_PER_BOOKING, {
        error: `A maximum of ${MAX_SEATS_PER_BOOKING} seats can be booked at once`,
      }),
    passengers: z
      .array(passengerInputSchema)
      .min(1)
      .max(MAX_SEATS_PER_BOOKING),
  })
  .refine((data) => data.seatIds.length === data.passengers.length, {
    message: 'Number of seats must match number of passengers',
    path: ['passengers'],
  })
  .refine((data) => new Set(data.seatIds).size === data.seatIds.length, {
    message: 'Duplicate seatIds are not allowed',
    path: ['seatIds'],
  })
  .refine((data) => data.fromStationId !== data.toStationId, {
    message: 'Origin and destination stations must be different',
    path: ['toStationId'],
  });

export const createBookingSchema = bookingPayloadSchema.safeExtend({
  idempotencyKey: z.string().trim().min(8).max(128),
  confirmationId: z.uuid({ error: 'Invalid confirmationId' }).optional(),
});

export const bookingIdParamsSchema = z.object({
  bookingId: z.uuid({ error: 'Invalid bookingId' }),
});

export const listBookingsQuerySchema = z.object({
  status: z
    .enum([
      BookingStatus.PAYMENT_PENDING,
      BookingStatus.CONFIRMING,
      BookingStatus.CONFIRMED,
      BookingStatus.CANCELLING,
      BookingStatus.FAILED,
      BookingStatus.CANCELLED,
      BookingStatus.EXPIRED,
    ])
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const verifyPaymentSchema = z.object({
  razorpayPaymentId: z.string().trim().min(1),
  razorpaySignature: z.string().trim().min(1),
});

export type PassengerInput = z.infer<typeof passengerInputSchema>;
export type BookingPayloadInput = z.infer<typeof bookingPayloadSchema>;
export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type BookingIdParams = z.infer<typeof bookingIdParamsSchema>;
export type ListBookingsQuery = z.infer<typeof listBookingsQuerySchema>;
export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;
