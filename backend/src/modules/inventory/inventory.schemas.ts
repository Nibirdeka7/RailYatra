import { z } from 'zod/v4';
import { SeatStatus, SeatType } from '../../generated/prisma/client.js';

export const scheduleIdParamsSchema = z.object({
  scheduleId: z.uuid({ error: 'Invalid scheduleId' }),
});

export const getSeatsQuerySchema = z
  .object({
    fromSeq: z.coerce.number().int().positive().optional(),
    toSeq: z.coerce.number().int().positive().optional(),
    seatType: z
      .enum([
        SeatType.LOWER,
        SeatType.MIDDLE,
        SeatType.UPPER,
        SeatType.SIDE_LOWER,
        SeatType.SIDE_UPPER,
      ])
      .optional(),
    status: z
      .enum([SeatStatus.AVAILABLE, SeatStatus.LOCKED, SeatStatus.BOOKED, SeatStatus.CANCELLED])
      .optional(),
  })
  .refine(
    (data) =>
      (data.fromSeq === undefined && data.toSeq === undefined) ||
      (data.fromSeq !== undefined && data.toSeq !== undefined && data.fromSeq < data.toSeq),
    {
      message: 'Both fromSeq and toSeq must be provided together with fromSeq < toSeq',
    },
  );

export type ScheduleIdParams = z.infer<typeof scheduleIdParamsSchema>;
export type GetSeatsQuery = z.infer<typeof getSeatsQuerySchema>;
