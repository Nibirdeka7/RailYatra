import { apiClient } from './client';
import type { ScheduleAvailability, ScheduleSeatsResponse, SeatStatus, SeatType } from '../types/api';

export const inventoryApi = {
  getAvailability: async (scheduleId: string) => {
    const { data } = await apiClient.get<{ data: ScheduleAvailability }>(
      `/inventory/schedules/${scheduleId}/availability`,
    );
    return data.data;
  },

  getSeats: async (
    scheduleId: string,
    params?: { fromSeq?: number; toSeq?: number; seatType?: SeatType; status?: SeatStatus },
  ) => {
    const { data } = await apiClient.get<{ data: ScheduleSeatsResponse }>(
      `/inventory/schedules/${scheduleId}/seats`,
      { params },
    );
    return data.data;
  },
};
