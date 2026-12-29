import { apiClient } from './client';
import type { SeatType } from '../utils/constants';

export interface StationSuggestion {
  stationId: string;
  name: string;
  code: string;
  city: string;
  state: string | null;
  score: number;
}

export interface SearchTrainItem {
  scheduleId: string;
  trainId: string;
  trainNumber: string;
  trainName: string;
  coachName: string;
  departureDate: string;
  status: string;
  fromStation: {
    stationId: string;
    name: string;
    code: string;
    city: string;
    departureTime: string | null;
    sequenceNumber: number;
  };
  toStation: {
    stationId: string;
    name: string;
    code: string;
    city: string;
    arrivalTime: string | null;
    sequenceNumber: number;
  };
  fromSeq: number;
  toSeq: number;
  distance: number;
  fareRange: { min: number | null; max: number | null; currency: string };
  seatSummary: {
    total: number;
    available: number;
    LOWER: number;
    MIDDLE: number;
    UPPER: number;
    SIDE_LOWER: number;
    SIDE_UPPER: number;
  };
  notice: string | null;
  noticeFlagged: boolean;
}

export interface SearchTrainsResponse {
  from: { id: string; name: string; code: string } | null;
  to: { id: string; name: string; code: string } | null;
  date: string;
  count: number;
  message?: string;
  trains: SearchTrainItem[];
}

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
