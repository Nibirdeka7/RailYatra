import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod/v4';
import { BookingStatus } from '../../generated/prisma/client.js';
import * as bookingService from '../../modules/booking/booking.service.js';
import type { McpUserContext } from '../mcp.context.js';
import { toMcpErrorResult } from '../mcp.errors.js';

const inputSchema = z.object({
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
    .optional()
    .describe('Optional booking status filter'),
  page: z.number().int().min(1).default(1).describe('Page number (1-indexed)'),
  limit: z.number().int().min(1).max(50).default(10).describe('Items per page (max 50)'),
});

const outputSchema = z.object({
  bookings: z.array(
    z.object({
      id: z.string(),
      pnr: z.string(),
      status: z.string(),
      trainNumber: z.string(),
      trainName: z.string(),
      departureDate: z.string(),
      totalAmount: z.string(),
      seatCount: z.number(),
      fromStation: z.object({ id: z.string(), name: z.string(), code: z.string() }).nullable(),
      toStation: z.object({ id: z.string(), name: z.string(), code: z.string() }).nullable(),
      createdAt: z.string(),
    }),
  ),
  pagination: z.object({
    page: z.number(),
    limit: z.number(),
    total: z.number(),
    totalPages: z.number(),
  }),
});

export function registerListMyBookingsTool(server: McpServer, user: McpUserContext): void {
  server.registerTool(
    'list_my_bookings',
    {
      title: 'List My Bookings',
      description: 'List paginated booking history scoped strictly to the authenticated user.',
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
        const result = await bookingService.listUserBookings(user.userId, {
          ...(args.status ? { status: args.status } : {}),
          page: args.page,
          limit: args.limit,
        });

        const payload = {
          bookings: result.bookings.map((b) => ({
            id: b.id,
            pnr: b.pnr,
            status: b.status,
            trainNumber: b.trainNumber,
            trainName: b.trainName,
            departureDate: b.departureDate,
            totalAmount: b.totalAmount,
            seatCount: b.seatCount,
            fromStation: b.fromStation,
            toStation: b.toStation,
            createdAt: b.createdAt.toISOString(),
          })),
          pagination: result.pagination,
        };

        return {
          content: [
            {
              type: 'text',
              text: `Returned ${payload.bookings.length} of ${payload.pagination.total} booking(s) (page ${payload.pagination.page}/${Math.max(1, payload.pagination.totalPages)}).`,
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
