import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod/v4';
import { env } from '../../config/env.js';
import { MAX_SEATS_PER_BOOKING, passengerInputSchema } from '../../modules/booking/booking.schemas.js';
import * as bookingService from '../../modules/booking/booking.service.js';
import { buildWebBookingUrl, type McpUserContext } from '../mcp.context.js';
import { toMcpErrorResult } from '../mcp.errors.js';

const inputSchema = z
  .object({
    confirmationId: z
      .uuid()
      .describe('Required single-use 5-minute confirmationId obtained from preview_booking'),
    scheduleId: z.uuid().describe('Active schedule UUID (must match preview)'),
    fromStationId: z.uuid().describe('Origin station UUID (must match preview)'),
    toStationId: z.uuid().describe('Destination station UUID (must match preview)'),
    seatIds: z
      .array(z.uuid())
      .min(1)
      .max(MAX_SEATS_PER_BOOKING)
      .describe('1 to 6 seat UUIDs (must match preview)'),
    passengers: z
      .array(passengerInputSchema)
      .min(1)
      .max(MAX_SEATS_PER_BOOKING)
      .describe('Passenger details (must match preview)'),
    idempotencyKey: z
      .string()
      .trim()
      .min(8)
      .max(128)
      .optional()
      .describe('Optional idempotency key; defaults to mcp-<confirmationId>'),
  })
  .refine((d) => d.seatIds.length === d.passengers.length, {
    message: 'Number of seats must match number of passengers',
  })
  .refine((d) => new Set(d.seatIds).size === d.seatIds.length, {
    message: 'Duplicate seatIds are not allowed',
  });

const outputSchema = z.object({
  bookingId: z.string(),
  pnr: z.string(),
  status: z.string(),
  totalAmount: z.string(),
  currency: z.string(),
  lockExpiresAt: z.string(),
  paymentStatus: z.string(),
  paymentLinkUrl: z.string().nullable(),
  webUrl: z.string(),
});

interface CreatedBookingLike {
  bookingId: string;
  pnr: string;
  status: string;
  totalAmount: string;
  currency: string;
  lockExpiresAt: string;
  paymentOrder?: {
    status?: string;
    gatewayPaymentLinkUrl?: string | null;
  };
}

export function registerCreateBookingTool(server: McpServer, user: McpUserContext): void {
  server.registerTool(
    'create_booking',
    {
      title: 'Create Booking',
      description:
        'Hold seats for 10 minutes and generate an expiring payment link after explicit user confirmation. Requires a valid unused confirmationId from preview_booking. Never marks a booking paid.',
      inputSchema,
      outputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const result = (await bookingService.createBooking(
          user.userId,
          {
            scheduleId: args.scheduleId,
            fromStationId: args.fromStationId,
            toStationId: args.toStationId,
            seatIds: args.seatIds,
            passengers: args.passengers,
            confirmationId: args.confirmationId,
            idempotencyKey: args.idempotencyKey ?? `mcp-${args.confirmationId}`,
          },
          { requireConfirmation: true },
        )) as CreatedBookingLike;

        const webUrl = buildWebBookingUrl(env.FRONTEND_URL, result.bookingId);
        const payload = {
          bookingId: result.bookingId,
          pnr: result.pnr,
          status: result.status,
          totalAmount: result.totalAmount,
          currency: result.currency,
          lockExpiresAt: result.lockExpiresAt,
          paymentStatus: result.paymentOrder?.status ?? 'CREATED',
          paymentLinkUrl: result.paymentOrder?.gatewayPaymentLinkUrl ?? null,
          webUrl,
        };

        const checkoutNote = payload.paymentLinkUrl
          ? ` Payment link: ${payload.paymentLinkUrl}.`
          : ` Complete checkout at ${webUrl}.`;

        return {
          content: [
            {
              type: 'text',
              text: `Booking ${payload.pnr} created (status: ${payload.status}). Seats held until ${payload.lockExpiresAt}. Total: ${payload.currency} ${payload.totalAmount}.${checkoutNote} Payment must be completed by the user.`,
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
