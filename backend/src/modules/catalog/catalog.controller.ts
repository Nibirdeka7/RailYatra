import {
  asyncHandler,
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
} from '../../shared/index.js';
import type {
  CreateRouteInput,
  CreateScheduleInput,
  CreateStationInput,
  CreateTrainInput,
  ListSchedulesQuery,
  ListStationsQuery,
  ScheduleIdParams,
  StationIdParams,
  TrainIdParams,
} from './catalog.schemas.js';
import * as catalogService from './catalog.service.js';

export const createStation = asyncHandler(async (req, res) => {
  const body = getValidatedBody<CreateStationInput>(req);
  const station = await catalogService.createStation(body);

  res.status(201).json({
    success: true,
    message: 'Station created successfully',
    data: station,
  });
});

export const getAllStations = asyncHandler(async (req, res) => {
  const query = getValidatedQuery<ListStationsQuery>(req);
  const result = await catalogService.getAllStations(query);

  res.status(200).json({
    success: true,
    data: result.stations,
    pagination: result.pagination,
  });
});

export const getStationById = asyncHandler(async (req, res) => {
  const { stationId } = getValidatedParams<StationIdParams>(req);
  const station = await catalogService.getStationById(stationId);

  res.status(200).json({
    success: true,
    data: station,
  });
});

export const createTrain = asyncHandler(async (req, res) => {
  const body = getValidatedBody<CreateTrainInput>(req);
  const train = await catalogService.createTrain(body);

  res.status(201).json({
    success: true,
    message: 'Train created successfully',
    data: train,
  });
});

export const getAllTrains = asyncHandler(async (_req, res) => {
  const trains = await catalogService.getAllTrains();

  res.status(200).json({
    success: true,
    data: trains,
  });
});

export const getTrainById = asyncHandler(async (req, res) => {
  const { trainId } = getValidatedParams<TrainIdParams>(req);
  const train = await catalogService.getTrainById(trainId);

  res.status(200).json({
    success: true,
    data: train,
  });
});

export const createRoute = asyncHandler(async (req, res) => {
  const { trainId } = getValidatedParams<TrainIdParams>(req);
  const body = getValidatedBody<CreateRouteInput>(req);
  const route = await catalogService.createRoute(trainId, body);

  res.status(201).json({
    success: true,
    message: 'Route created successfully',
    data: route,
  });
});

export const createSchedule = asyncHandler(async (req, res) => {
  const body = getValidatedBody<CreateScheduleInput>(req);
  const result = await catalogService.createSchedule(body);

  res.status(201).json({
    success: true,
    message: 'Train schedule created successfully',
    data: result.schedule,
  });
});

export const getAllSchedules = asyncHandler(async (req, res) => {
  const query = getValidatedQuery<ListSchedulesQuery>(req);
  const schedules = await catalogService.getAllSchedules(query);

  res.status(200).json({
    success: true,
    data: schedules,
  });
});

export const cancelSchedule = asyncHandler(async (req, res) => {
  const { scheduleId } = getValidatedParams<ScheduleIdParams>(req);
  const result = await catalogService.cancelSchedule(scheduleId, req.correlationId);

  res.status(200).json({
    success: true,
    message: 'Schedule cancelled successfully',
    data: result,
  });
});
