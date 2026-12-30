import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod/v4';
import { SeatType } from '../../generated/prisma/client.js';
import * as inventoryService from '../../modules/inventory/inventory.service.js';
import { toMcpErrorResult } from '../mcp.errors.js';

const inputSchema = z
  .object({
    scheduleId: z.uuid().describe('Schedule UUID returned by search_trains'),
    fromSeq: z.number().int().positive().optional().describe('Boarding station sequenceNumber'),
    toSeq: z.number().int().positive().optional().describe('Alighting station sequenceNumber'),
    seatType: z
      .enum([
        SeatType.LOWER,
        SeatType.MIDDLE,
        SeatType.UPPER,
        SeatType.SIDE_LOWER,
        SeatType.SIDE_UPPER,
      ])
      .optional()
      .describe('Optional berth type filter'),
  })
  .refine(
    (d) =>
      (d.fromSeq === undefined && d.toSeq === undefined) ||
      (d.fromSeq !== undefined && d.toSeq !== undefined && d.fromSeq < d.toSeq),
    { message: 'Provide both fromSeq and toSeq together with fromSeq < toSeq' },
  );

const outputSchema = z.object({
  scheduleId: z.string(),
  fromSeq: z.number().optional(),
  toSeq: z.number().optional(),
  totalSeats: z.number(),
  availableCount: z.number(),
  seats: z.array(
    z.object({
      seatId: z.string(),
      seatNumber: z.number(),
      seatType: z.string(),
      price: z.string(),
      status: z.string(),
      segmentStatus: z.enum(['AVAILABLE', 'UNAVAILABLE']),
    }),
  ),
});

export function registerGetAvailableSeatsTool(server: McpServer): void {
  server.registerTool(
    'get_available_seats',
    {
      title: 'Get Available Seats',
      description:
        'List seats for a schedule with live segment-accurate availability (`segmentStatus`), seat numbers, berth types, and fares. Always pass `fromSeq` and `toSeq` from `search_trains` when checking a specific origin-destination segment.',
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
        const result = await inventoryService.getSeats(args.scheduleId, {
          ...(args.fromSeq !== undefined ? { fromSeq: args.fromSeq } : {}),
          ...(args.toSeq !== undefined ? { toSeq: args.toSeq } : {}),
          ...(args.seatType ? { seatType: args.seatType } : {}),
        });

        const seats = result.seats.map((s) => {
          const segmentStatus: 'AVAILABLE' | 'UNAVAILABLE' =
            'segmentStatus' in s && s.segmentStatus
              ? s.segmentStatus
              : s.status === 'AVAILABLE'
                ? 'AVAILABLE'
                : 'UNAVAILABLE';
          return {
            seatId: s.seatId,
            seatNumber: s.seatNumber,
            seatType: s.seatType,
            price: s.price,
            status: s.status,
            segmentStatus,
          };
        });

        const availableCount = seats.filter((s) => s.segmentStatus === 'AVAILABLE').length;
        const payload = {
          scheduleId: result.scheduleId,
          ...(args.fromSeq !== undefined ? { fromSeq: args.fromSeq } : {}),
          ...(args.toSeq !== undefined ? { toSeq: args.toSeq } : {}),
          totalSeats: result.totalSeats,
          availableCount,
          seats,
        };

        return {
          content: [
            {
              type: 'text',
              text: `${availableCount} of ${seats.length} matching seat(s) are available for schedule ${result.scheduleId}.`,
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
