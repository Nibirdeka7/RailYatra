import { apiClient } from './client';
import type { SeatType } from '../utils/constants';

export interface SeatItem {
  seatId: string;
  seatNumber: number;
  seatType: SeatType;
  price: string;
  status: string;
  segmentStatus?: 'AVAILABLE' | 'UNAVAILABLE';
}

export interface ScheduleAvailability {
  scheduleId: string;
  trainId: string;
  trainNumber: string;
  trainName: string;
  departureDate: string;
  status: string;
  totalSeats: number;
  available: number;
  locked: number;
  booked: number;
}

export const inventoryApi = {
  getAvailability: async (scheduleId: string) => {
    const { data } = await apiClient.get<{ data: ScheduleAvailability }>(
      `/inventory/schedules/${scheduleId}/availability`,
    );
    return data.data;
  },

  getSeats: async (
    scheduleId: string,
    params?: { fromSeq?: number; toSeq?: number; seatType?: SeatType; status?: string },
  ) => {
    const { data } = await apiClient.get<{
      data: { scheduleId: string; totalSeats: number; seats: SeatItem[] };
    }>(`/inventory/schedules/${scheduleId}/seats`, { params });
    return data.data;
  },
};
