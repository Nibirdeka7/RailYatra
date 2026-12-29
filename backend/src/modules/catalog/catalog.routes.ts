import { Router } from 'express';
import {
  requireAuth,
  requireRole,
  userRouteRateLimit,
  validate,
} from '../../shared/index.js';
import * as catalogController from './catalog.controller.js';
import {
  createRouteSchema,
  createScheduleSchema,
  createStationSchema,
  createTrainSchema,
  listSchedulesQuerySchema,
  listStationsQuerySchema,
  scheduleIdParamsSchema,
  stationIdParamsSchema,
  trainIdParamsSchema,
} from './catalog.schemas.js';

export const catalogRouter = Router();

catalogRouter.use(requireAuth, requireRole('ADMIN'));
catalogRouter.use(userRouteRateLimit({ max: 120, windowMs: 15 * 60 * 1000, keyPrefix: 'admin' }));

// Stations
catalogRouter.post(
  '/stations',
  validate({ body: createStationSchema }),
  catalogController.createStation,
);
catalogRouter.get(
  '/stations',
  validate({ query: listStationsQuerySchema }),
  catalogController.getAllStations,
);
catalogRouter.get(
  '/stations/:stationId',
  validate({ params: stationIdParamsSchema }),
  catalogController.getStationById,
);

// Trains & Routes
catalogRouter.post(
  '/trains',
  validate({ body: createTrainSchema }),
  catalogController.createTrain,
);
catalogRouter.get('/trains', catalogController.getAllTrains);
catalogRouter.get(
  '/trains/:trainId',
  validate({ params: trainIdParamsSchema }),
  catalogController.getTrainById,
);
catalogRouter.post(
  '/trains/:trainId/route',
  validate({ params: trainIdParamsSchema, body: createRouteSchema }),
  catalogController.createRoute,
);

// Schedules
catalogRouter.post(
  '/schedules',
  validate({ body: createScheduleSchema }),
  catalogController.createSchedule,
);
catalogRouter.get(
  '/schedules',
  validate({ query: listSchedulesQuerySchema }),
  catalogController.getAllSchedules,
);
catalogRouter.put(
  '/schedules/:scheduleId/cancel',
  validate({ params: scheduleIdParamsSchema }),
  catalogController.cancelSchedule,
);
