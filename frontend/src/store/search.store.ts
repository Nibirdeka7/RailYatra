import { create } from 'zustand';
import type { SearchTrainsResponse } from '../api/search.api';
import type { SeatType } from '../utils/constants';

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
  date: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
  seatType: '',
  results: null,

  setSearchParams: (from, to, date, seatType = '') => set({ from, to, date, seatType }),
  setResults: (results) => set({ results }),
}));
