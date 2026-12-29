import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod/v4';
import { MAX_SEATS_PER_BOOKING, passengerInputSchema } from '../../modules/booking/booking.schemas.js';
import * as bookingService from '../../modules/booking/booking.service.js';
import type { McpUserContext } from '../mcp.context.js';
import { toMcpErrorResult } from '../mcp.errors.js';

const inputSchema = z
  .object({
    scheduleId: z.uuid().describe('Active schedule UUID'),
    fromStationId: z.uuid().describe('Origin station UUID'),
    toStationId: z.uuid().describe('Destination station UUID'),
    seatIds: z.array(z.uuid()).min(1).max(MAX_SEATS_PER_BOOKING).describe('1 to 6 seat UUIDs to book'),
    passengers: z
      .array(passengerInputSchema)
      .min(1)
      .max(MAX_SEATS_PER_BOOKING)
      .describe('Passenger details matching seatIds count and order'),
  })
  .refine((d) => d.seatIds.length === d.passengers.length, {
    message: 'Number of seats must match number of passengers',
  })
  .refine((d) => new Set(d.seatIds).size === d.seatIds.length, {
    message: 'Duplicate seatIds are not allowed',
  });

const outputSchema = z.object({
  confirmationId: z.string(),
  expiresAt: z.string(),
  totalAmount: z.string(),
  currency: z.string(),
  summary: z.object({
    scheduleId: z.string(),
    trainId: z.string(),
    trainNumber: z.string(),
    trainName: z.string(),
    departureDate: z.string(),
    fromStation: z.object({
      stationId: z.string(),
      name: z.string(),
      code: z.string(),
      sequenceNumber: z.number(),
    }),
    toStation: z.object({
      stationId: z.string(),
      name: z.string(),
      code: z.string(),
      sequenceNumber: z.number(),
    }),
  }),
  seats: z.array(
    z.object({
      seatId: z.string(),
      seatNumber: z.number(),
      seatType: z.string(),
      price: z.string(),
      passengerName: z.string(),
    }),
  ),
  passengers: z.array(
    z.object({
      name: z.string(),
      age: z.number(),
      gender: z.string(),
    }),
  ),
  seniorBerthSuggestions: z.array(
    z.object({
      seatId: z.string(),
      seatNumber: z.number(),
      seatType: z.string(),
      price: z.string(),
    }),
  ),
});

export function registerPreviewBookingTool(server: McpServer, user: McpUserContext): void {
  server.registerTool(
    'preview_booking',
    {
      title: 'Preview Booking',
      description:
        'Validate seats and passengers, auto-suggest LOWER/SIDE_LOWER berths for seniors (age >= 60), compute exact fare, and mint a single-use 5-minute confirmationId required before calling create_booking.',
      inputSchema,
      outputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const preview = await bookingService.previewBooking(user.userId, args);
        const payload = {
          confirmationId: preview.confirmationId,
          expiresAt: preview.expiresAt.toISOString(),
          totalAmount: preview.totalAmount,
          currency: preview.currency,
          summary: preview.summary,
          seats: preview.seats,
          passengers: preview.passengers,
          seniorBerthSuggestions: preview.seniorBerthSuggestions,
        };

        const seniorNote =
          payload.seniorBerthSuggestions.length > 0
            ? ` Senior berth suggestion(s): ${payload.seniorBerthSuggestions
                .map((s) => `Seat ${s.seatNumber} (${s.seatType})`)
                .join(', ')}.`
            : '';

        return {
          content: [
            {
              type: 'text',
              text: `Preview ready for ${payload.summary.trainName} (${payload.summary.trainNumber}) on ${payload.summary.departureDate}: ${payload.seats.length} seat(s), total INR ${payload.totalAmount}. confirmationId=${payload.confirmationId} (expires ${payload.expiresAt}).${seniorNote} Ask the user to confirm before calling create_booking.`,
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
