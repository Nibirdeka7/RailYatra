import { z } from 'zod/v4';
import { ScheduleStatus, SeatType } from '../../generated/prisma/client.js';

const dateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'Date must be in YYYY-MM-DD format' });

const timeStringSchema = z
  .string()
  .trim()
  .regex(/^\d{2}:\d{2}$/, { error: 'Time must be in HH:MM format' });

export const createStationSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z
    .string()
    .trim()
    .min(2)
    .max(10)
    .transform((value) => value.toUpperCase()),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(1000).optional(),
});

export const listStationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().trim().min(1).max(100).optional(),
});

export const stationIdParamsSchema = z.object({
  stationId: z.uuid({ error: 'Invalid stationId' }),
});

export const seatInputSchema = z.object({
  seatNumber: z.coerce.number().int().positive(),
  seatType: z.enum([
    SeatType.LOWER,
    SeatType.MIDDLE,
    SeatType.UPPER,
    SeatType.SIDE_LOWER,
    SeatType.SIDE_UPPER,
  ]),
  price: z.coerce.number().positive().max(100_000),
});

export const createTrainSchema = z.object({
  trainNumber: z.string().trim().min(2).max(20),
  trainName: z.string().trim().min(2).max(120),
  coachName: z.string().trim().min(1).max(20).default('AC'),
  notice: z.string().trim().max(1000).optional(),
  seats: z.array(seatInputSchema).min(1).max(200),
});

export const trainIdParamsSchema = z.object({
  trainId: z.uuid({ error: 'Invalid trainId' }),
});

export const routeStationInputSchema = z.object({
  stationId: z.uuid({ error: 'Invalid stationId' }),
  sequenceNumber: z.coerce.number().int().positive(),
  arrivalTime: timeStringSchema.nullable().optional(),
  departureTime: timeStringSchema.nullable().optional(),
  distanceFromOrigin: z.coerce.number().min(0).default(0),
});

export const createRouteSchema = z.object({
  stations: z.array(routeStationInputSchema).min(2).max(100),
});

export const createScheduleSchema = z.object({
  trainId: z.uuid({ error: 'Invalid trainId' }),
  departureDate: dateOnlySchema,
});

export const listSchedulesQuerySchema = z.object({
  trainId: z.uuid({ error: 'Invalid trainId' }).optional(),
  status: z.enum([ScheduleStatus.ACTIVE, ScheduleStatus.CANCELLED]).optional(),
  date: dateOnlySchema.optional(),
});

export const scheduleIdParamsSchema = z.object({
  scheduleId: z.uuid({ error: 'Invalid scheduleId' }),
});

export type CreateStationInput = z.infer<typeof createStationSchema>;
export type ListStationsQuery = z.infer<typeof listStationsQuerySchema>;
export type StationIdParams = z.infer<typeof stationIdParamsSchema>;
export type CreateTrainInput = z.infer<typeof createTrainSchema>;
export type TrainIdParams = z.infer<typeof trainIdParamsSchema>;
export type CreateRouteInput = z.infer<typeof createRouteSchema>;
export type CreateScheduleInput = z.infer<typeof createScheduleSchema>;
export type ListSchedulesQuery = z.infer<typeof listSchedulesQuerySchema>;
export type ScheduleIdParams = z.infer<typeof scheduleIdParamsSchema>;
