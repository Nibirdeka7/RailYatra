import { create } from 'zustand';
import type { SearchTrainsResponse, SeatType } from '../types/api';
import { isoDateOffset } from '../utils/format';

interface SearchState {
  from: string;
  to: string;
  date: string;
  seatType: SeatType | '';
  results: SearchTrainsResponse | null;
  setSearchParams: (from: string, to: string, date: string, seatType?: SeatType | '') => void;
  setResults: (results: SearchTrainsResponse | null) => void;
}

export const useSearchStore = create<SearchState>((set) => ({
  from: '',
  to: '',
  date: isoDateOffset(1),
  seatType: '',
  results: null,

  setSearchParams: (from, to, date, seatType = '') => set({ from, to, date, seatType }),
  setResults: (results) => set({ results }),
}));
