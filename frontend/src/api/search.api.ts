import { apiClient } from './client';
import type { SearchTrainsResponse, SeatType, StationSuggestion } from '../types/api';

export const searchApi = {
  autocomplete: async (q: string, limit = 8) => {
    const { data } = await apiClient.get<{ data: StationSuggestion[] }>('/search/autocomplete', {
      params: { q, limit },
    });
    return data.data;
  },

  searchTrains: async (params: {
    from: string;
    to: string;
    date?: string;
    seatType?: SeatType;
  }) => {
    const { data } = await apiClient.get<{ data: SearchTrainsResponse }>('/search/trains', {
      params,
    });
    return data.data;
  },
};
