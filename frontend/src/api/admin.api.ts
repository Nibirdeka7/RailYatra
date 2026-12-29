import { apiClient } from './client';
import type { SeatType } from '../utils/constants';

export interface AdminStation {
  id: string;
  name: string;
  code: string;
  city: string;
  state: string | null;
  description: string | null;
}

export interface AdminTrain {
  id: string;
  trainNumber: string;
  trainName: string;
  coachName: string;
  totalSeats: number;
  notice: string | null;
}

export interface AdminSchedule {
  id: string;
  trainId: string;
  departureDate: string;
  status: string;
  train?: AdminTrain;
}

export const adminApi = {
  listStations: async (search?: string) => {
    const { data } = await apiClient.get<{ data: AdminStation[] }>('/admins/stations', {
      params: { page: 1, limit: 100, search },
    });
    return data.data;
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

  listSchedules: async () => {
    const { data } = await apiClient.get<{ data: AdminSchedule[] }>('/admins/schedules');
    return data.data;
  },

  createSchedule: async (payload: { trainId: string; departureDate: string }) => {
    const { data } = await apiClient.post<{ data: AdminSchedule }>('/admins/schedules', payload);
    return data.data;
  },

  cancelSchedule: async (scheduleId: string) => {
    const { data } = await apiClient.put(`/admins/schedules/${scheduleId}/cancel`);
    return data;
  },
};
