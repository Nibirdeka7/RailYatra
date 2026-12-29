import { create } from 'zustand';
import type { PassengerPayload, SearchTrainItem, SeatItem } from '../types/api';
import { MAX_SEATS_PER_BOOKING } from '../utils/constants';

export interface SelectedStationRef {
  stationId: string;
  name: string;
  code: string;
  sequenceNumber: number;
}

interface BookingDraftState {
  selectedTrain: SearchTrainItem | null;
  scheduleId: string | null;
  fromStation: SelectedStationRef | null;
  toStation: SelectedStationRef | null;
  selectedSeats: Map<string, SeatItem>;
  passengers: PassengerPayload[];
  setSelectedTrain: (train: SearchTrainItem) => void;
  toggleSeat: (seat: SeatItem) => boolean;
  removeSeat: (seatId: string) => void;
  setPassengers: (passengers: PassengerPayload[]) => void;
  reset: () => void;
}

export const useBookingStore = create<BookingDraftState>((set, get) => ({
  selectedTrain: null,
  scheduleId: null,
  fromStation: null,
  toStation: null,
  selectedSeats: new Map(),
  passengers: [],

  setSelectedTrain: (train) =>
    set({
      selectedTrain: train,
      scheduleId: train.scheduleId,
      fromStation: {
        stationId: train.fromStation.stationId,
        name: train.fromStation.name,
        code: train.fromStation.code,
        sequenceNumber: train.fromStation.sequenceNumber,
      },
      toStation: {
        stationId: train.toStation.stationId,
        name: train.toStation.name,
        code: train.toStation.code,
        sequenceNumber: train.toStation.sequenceNumber,
      },
      selectedSeats: new Map(),
      passengers: [],
    }),

  toggleSeat: (seat) => {
    const next = new Map(get().selectedSeats);
    if (next.has(seat.seatId)) {
      next.delete(seat.seatId);
    } else {
      if (next.size >= MAX_SEATS_PER_BOOKING) {
        return false;
      }
      next.set(seat.seatId, seat);
    }
    set({ selectedSeats: next });
    return true;
  },

  removeSeat: (seatId) => {
    const next = new Map(get().selectedSeats);
    next.delete(seatId);
    set({ selectedSeats: next });
  },

  setPassengers: (passengers) => set({ passengers }),

  reset: () =>
    set({
      selectedTrain: null,
      scheduleId: null,
      fromStation: null,
      toStation: null,
      selectedSeats: new Map(),
      passengers: [],
    }),
}));
