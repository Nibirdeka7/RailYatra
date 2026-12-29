import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod/v4';
import { env } from '../../config/env.js';
import * as bookingService from '../../modules/booking/booking.service.js';
import { buildWebBookingUrl, type McpUserContext } from '../mcp.context.js';
import { toMcpErrorResult } from '../mcp.errors.js';

const inputSchema = z.object({
  bookingId: z.uuid().describe('Booking UUID owned by the authenticated user'),
});

const outputSchema = z.object({
  bookingId: z.string(),
  pnr: z.string(),
  status: z.string(),
  trainNumber: z.string(),
  trainName: z.string(),
  departureDate: z.string(),
  totalAmount: z.string(),
  fromStation: z.object({ id: z.string(), name: z.string(), code: z.string() }).nullable(),
  toStation: z.object({ id: z.string(), name: z.string(), code: z.string() }).nullable(),
  paymentStatus: z.string().nullable(),
  paymentLinkUrl: z.string().nullable(),
  refundStatus: z.string().nullable(),
  lockExpiresAt: z.string().nullable(),
  lockExpiresInSeconds: z.number().nullable(),
  failureReason: z.string().nullable(),
  seats: z.array(
    z.object({
      seatId: z.string(),
      seatNumber: z.number(),
      seatType: z.string(),
      price: z.string(),
    }),
  ),
  passengers: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      age: z.number(),
      gender: z.string(),
      seatId: z.string().nullable(),
    }),
  ),
  webUrl: z.string(),
});

export function registerGetBookingDetailsTool(server: McpServer, user: McpUserContext): void {
  server.registerTool(
    'get_booking_details',
    {
      title: 'Get Booking Details',
      description:
        'Fetch live status, seats, passengers, payment status, refund status, and remaining lock countdown for a booking owned by the authenticated user.',
      inputSchema,
      outputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const booking = await bookingService.getBooking(args.bookingId, user.userId);
        const latestRefund = booking.paymentOrder?.refunds?.[0] ?? null;

        const payload = {
          bookingId: booking.id,
          pnr: booking.pnr,
          status: booking.status,
          trainNumber: booking.trainNumber,
          trainName: booking.trainName,
          departureDate: booking.departureDate,
          totalAmount: booking.totalAmount,
          fromStation: booking.fromStation,
          toStation: booking.toStation,
          paymentStatus: booking.paymentOrder?.status ?? null,
          paymentLinkUrl: booking.paymentOrder?.gatewayPaymentLinkUrl ?? null,
          refundStatus: latestRefund?.status ?? null,
          lockExpiresAt: booking.lockExpiresAt ? booking.lockExpiresAt.toISOString() : null,
          lockExpiresInSeconds: booking.lockExpiresInSeconds,
          failureReason: booking.failureReason,
          seats: booking.seats,
          passengers: booking.passengers,
          webUrl: buildWebBookingUrl(env.FRONTEND_URL, booking.id),
        };

        const countdownNote =
          payload.lockExpiresInSeconds !== null
            ? ` Lock expires in ${payload.lockExpiresInSeconds}s.`
            : '';

        return {
          content: [
            {
              type: 'text',
              text: `Booking ${payload.pnr} (${payload.trainName} ${payload.trainNumber} on ${payload.departureDate}): status=${payload.status}, payment=${payload.paymentStatus ?? 'NONE'}, refund=${payload.refundStatus ?? 'NONE'}.${countdownNote}`,
            },
          ],
          structuredContent: payload,
        };
      } catch (err) {
        return toMcpErrorResult(err);
      }
    },
  );
}
