import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod/v4';
import { SeatType } from '../../generated/prisma/client.js';
import * as searchService from '../../modules/search/search.service.js';
import { toMcpErrorResult } from '../mcp.errors.js';

const inputSchema = z.object({
  from: z.string().trim().min(1).max(100).describe('Origin station code, name, or city (fuzzy supported)'),
  to: z.string().trim().min(1).max(100).describe('Destination station code, name, or city (fuzzy supported)'),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe('Optional departure date in YYYY-MM-DD format'),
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
});

const seatTypeBucketSchema = z.object({
  total: z.number(),
  available: z.number(),
  minPrice: z.number().nullable(),
  maxPrice: z.number().nullable(),
});

const outputSchema = z.object({
  from: z
    .object({ id: z.string(), name: z.string(), code: z.string(), resolved: z.string().optional() })
    .nullable(),
  to: z
    .object({ id: z.string(), name: z.string(), code: z.string(), resolved: z.string().optional() })
    .nullable(),
  date: z.string(),
  count: z.number(),
  message: z.string().optional(),
  trains: z.array(
    z.object({
      scheduleId: z.string(),
      trainId: z.string(),
      trainNumber: z.string(),
      trainName: z.string(),
      departureDate: z.string(),
      fromStation: z.object({
        stationId: z.string(),
        name: z.string(),
        code: z.string(),
        departureTime: z.string().nullable(),
        sequenceNumber: z.number(),
      }),
      toStation: z.object({
        stationId: z.string(),
        name: z.string(),
        code: z.string(),
        arrivalTime: z.string().nullable(),
        sequenceNumber: z.number(),
      }),
      fromSeq: z.number(),
      toSeq: z.number(),
      distance: z.number(),
      fareRange: z.object({
        min: z.number().nullable(),
        max: z.number().nullable(),
        currency: z.string(),
      }),
      seatSummary: z.object({
        total: z.number(),
        available: z.number(),
        byType: z.record(z.string(), seatTypeBucketSchema),
      }),
      notice: z.string().nullable(),
      sanitizedFlag: z.boolean(),
    }),
  ),
});

export function registerSearchTrainsTool(server: McpServer): void {
  server.registerTool(
    'search_trains',
    {
      title: 'Search Trains',
      description:
        'Search active future trains between two stations (fuzzy match supported) with live segment-accurate seat availability, fares, timings, and sanitized train notices.',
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
        const result = await searchService.searchTrains({
          from: args.from,
          to: args.to,
          ...(args.date ? { date: args.date } : {}),
          ...(args.seatType ? { seatType: args.seatType } : {}),
        });

        const payload = {
          from: result.from,
          to: result.to,
          date: result.date,
          count: result.count,
          ...('message' in result && result.message ? { message: result.message } : {}),
          trains: result.trains.map((t) => ({
            scheduleId: t.scheduleId,
            trainId: t.trainId,
            trainNumber: t.trainNumber,
            trainName: t.trainName,
            departureDate: t.departureDate,
            fromStation: {
              stationId: t.fromStation.stationId,
              name: t.fromStation.name,
              code: t.fromStation.code,
              departureTime: t.fromStation.departureTime,
              sequenceNumber: t.fromStation.sequenceNumber,
            },
            toStation: {
              stationId: t.toStation.stationId,
              name: t.toStation.name,
              code: t.toStation.code,
              arrivalTime: t.toStation.arrivalTime,
              sequenceNumber: t.toStation.sequenceNumber,
            },
            fromSeq: t.fromSeq,
            toSeq: t.toSeq,
            distance: t.distance,
            fareRange: t.fareRange,
            seatSummary: {
              total: t.seatSummary.total,
              available: t.seatSummary.available,
              byType: t.seatSummary.byType,
            },
            notice: t.notice,
            sanitizedFlag: t.noticeFlagged,
          })),
        };

        const summary =
          payload.count === 0
            ? (payload.message ?? `No active trains found from "${args.from}" to "${args.to}".`)
            : `Found ${payload.count} train(s) from ${payload.from?.name ?? args.from} to ${payload.to?.name ?? args.to} on ${payload.date}.`;

        return {
          content: [{ type: 'text', text: summary }],
          structuredContent: payload,
        };
      } catch (err) {
        return toMcpErrorResult(err);
      }
    },
  );
}
