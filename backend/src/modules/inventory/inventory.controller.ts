import { asyncHandler, getValidatedParams, getValidatedQuery } from '../../shared/index.js';
import type { GetSeatsQuery, ScheduleIdParams } from './inventory.schemas.js';
import * as inventoryService from './inventory.service.js';

export const getScheduleAvailability = asyncHandler(async (req, res) => {
  const { scheduleId } = getValidatedParams<ScheduleIdParams>(req);
  const data = await inventoryService.getAvailability(scheduleId);

  res.status(200).json({
    success: true,
    data,
  });
});

export const getScheduleSeats = asyncHandler(async (req, res) => {
  const { scheduleId } = getValidatedParams<ScheduleIdParams>(req);
  const query = getValidatedQuery<GetSeatsQuery>(req);
  const data = await inventoryService.getSeats(scheduleId, query);

  res.status(200).json({
    success: true,
    data,
  });
});
