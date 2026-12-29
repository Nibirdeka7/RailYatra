import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod/v4';
import * as bookingService from '../../modules/booking/booking.service.js';
import type { McpUserContext } from '../mcp.context.js';
import { toMcpErrorResult } from '../mcp.errors.js';

const inputSchema = z.object({
  bookingId: z.uuid().describe('Booking UUID owned by the authenticated user'),
  confirmCancellation: z
    .literal(true, { error: 'confirmCancellation must be explicitly set to true' })
    .describe('Explicit confirmation flag required before cancelling a booking'),
  reason: z.string().trim().max(300).optional().describe('Optional cancellation reason'),
});

const outputSchema = z.object({
  bookingId: z.string(),
  pnr: z.string(),
  status: z.string(),
  refundQueued: z.boolean(),
  reason: z.string().nullable(),
});

export function registerCancelBookingTool(server: McpServer, user: McpUserContext): void {
  server.registerTool(
    'cancel_booking',
    {
      title: 'Cancel Booking',
      description:
        'Cancel a booking owned by the authenticated user, release its segment seat locks, and enqueue an idempotent refund if already paid. Requires confirmCancellation=true.',
      inputSchema,
      outputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await bookingService.cancelBooking(args.bookingId, user.userId);
        const payload = {
          bookingId: result.bookingId,
          pnr: result.pnr,
          status: result.status,
          refundQueued: result.refundQueued,
          reason: args.reason ?? null,
        };

        return {
          content: [
            {
              type: 'text',
              text: `Booking ${payload.pnr} cancelled and seats released.${payload.refundQueued ? ' Refund job has been queued.' : ''}`,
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
