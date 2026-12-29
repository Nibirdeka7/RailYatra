import { Router } from 'express';
import {
  ipRateLimit,
  requireAuth,
  userRouteRateLimit,
  validate,
} from '../../shared/index.js';
import * as inventoryController from './inventory.controller.js';
import { getSeatsQuerySchema, scheduleIdParamsSchema } from './inventory.schemas.js';

export const inventoryRouter = Router();

inventoryRouter.get(
  '/schedules/:scheduleId/availability',
  ipRateLimit({ max: 120, windowMs: 60 * 1000, keyPrefix: 'inventory-avail' }),
  validate({ params: scheduleIdParamsSchema }),
  inventoryController.getScheduleAvailability,
);

inventoryRouter.get(
  '/schedules/:scheduleId/seats',
  requireAuth,
  userRouteRateLimit({ max: 120, windowMs: 60 * 1000, keyPrefix: 'inventory-seats' }),
  validate({ params: scheduleIdParamsSchema, query: getSeatsQuerySchema }),
  inventoryController.getScheduleSeats,
);
