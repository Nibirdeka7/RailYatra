import { apiClient } from './client';
import type {
  AdminSchedule,
  AdminStation,
  AdminTrain,
  PaginationDto,
  ScheduleStatus,
  SeatType,
} from '../types/api';

export const adminApi = {
  listStations: async (params?: { page?: number; limit?: number; search?: string }) => {
    const { data } = await apiClient.get<{ data: AdminStation[]; pagination: PaginationDto }>(
      '/admins/stations',
      { params: { page: params?.page ?? 1, limit: params?.limit ?? 50, search: params?.search } },
    );
    return data;
  },

  createStation: async (payload: {
    name: string;
    code: string;
    city: string;
    state?: string;
    description?: string;
  }) => {
    const { data } = await apiClient.post<{ data: AdminStation }>('/admins/stations', payload);
    return data.data;
  },

  listTrains: async () => {
    const { data } = await apiClient.get<{ data: AdminTrain[] }>('/admins/trains');
    return data.data;
  },

  createTrain: async (payload: {
    trainNumber: string;
    trainName: string;
    coachName: string;
    notice?: string;
    seats: Array<{ seatNumber: number; seatType: SeatType; price: number }>;
  }) => {
    const { data } = await apiClient.post<{ data: AdminTrain }>('/admins/trains', payload);
    return data.data;
  },

  createRoute: async (
    trainId: string,
    payload: {
      stations: Array<{
        stationId: string;
        sequenceNumber: number;
        arrivalTime?: string | null;
        departureTime?: string | null;
        distanceFromOrigin: number;
      }>;
    },
  ) => {
    const { data } = await apiClient.post<{ data: AdminTrain['route'] }>(
      `/admins/trains/${trainId}/route`,
      payload,
    );
    return data.data;
  },

  listSchedules: async (params?: { trainId?: string; status?: ScheduleStatus; date?: string }) => {
    const { data } = await apiClient.get<{ data: AdminSchedule[] }>('/admins/schedules', {
      params,
    });
    return data.data;
  },

  createSchedule: async (payload: { trainId: string; departureDate: string }) => {
    const { data } = await apiClient.post<{ data: AdminSchedule }>('/admins/schedules', payload);
    return data.data;
  },

  cancelSchedule: async (scheduleId: string) => {
    const { data } = await apiClient.put<{
      data: {
        cancelledBookings: number;
        deletedSegmentLocks: number;
        refundJobsQueued: number;
      };
    }>(`/admins/schedules/${scheduleId}/cancel`);
    return data.data;
  },
};
