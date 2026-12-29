import { apiClient } from './client';
import type { BookingStatus, SeatType } from '../utils/constants';

export interface PassengerPayload {
  name: string;
  age: number;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
}

export interface BookingPreviewResponse {
  confirmationId: string;
  expiresAt: string;
  totalAmount: string;
  currency: string;
  summary: {
    scheduleId: string;
    trainId: string;
    trainNumber: string;
    trainName: string;
    departureDate: string;
    fromStation: { stationId: string; name: string; code: string; sequenceNumber: number };
    toStation: { stationId: string; name: string; code: string; sequenceNumber: number };
  };
  seats: Array<{
    seatId: string;
    seatNumber: number;
    seatType: SeatType;
    price: string;
    passengerName: string;
  }>;
  passengers: PassengerPayload[];
  seniorBerthSuggestions: Array<{
    seatId: string;
    seatNumber: number;
    seatType: SeatType;
    price: string;
  }>;
}

export interface PaymentOrderDto {
  id?: string;
  paymentOrderId?: string;
  status: string;
  gatewayOrderId: string | null;
  gatewayPaymentId?: string | null;
  gatewayPaymentLinkUrl: string | null;
  gatewayProvider?: string;
  keyId?: string | null;
  amount: string;
  currency: string;
  refunds?: Array<{ id: string; status: string; amount: string; reason: string | null }>;
}

export interface BookingDetailDto {
  id: string;
  pnr: string;
  status: BookingStatus;
  scheduleId: string;
  trainNumber: string;
  trainName: string;
  departureDate: string;
  totalAmount: string;
  seatCount: number;
  fromStation: { id: string; name: string; code: string } | null;
  toStation: { id: string; name: string; code: string } | null;
  fromSeq: number | null;
  toSeq: number | null;
  paymentOrderId: string | null;
  paymentOrder: PaymentOrderDto | null;
  lockExpiresAt: string | null;
  lockExpiresInSeconds: number | null;
  failureReason: string | null;
  seats: Array<{ seatId: string; seatNumber: number; seatType: SeatType; price: string }>;
  passengers: Array<{ id: string; name: string; age: number; gender: string; seatId: string | null }>;
  createdAt: string;
}

export interface CreateBookingResult {
  bookingId: string;
  pnr: string;
  status: BookingStatus;
  totalAmount: string;
  currency: string;
  lockExpiresAt: string;
  paymentOrder: PaymentOrderDto;
}

export const bookingApi = {
  previewBooking: async (payload: {
    scheduleId: string;
    fromStationId: string;
    toStationId: string;
    seatIds: string[];
    passengers: PassengerPayload[];
  }) => {
    const { data } = await apiClient.post<{ data: BookingPreviewResponse }>(
      '/bookings/preview',
      payload,
    );
    return data.data;
  },

  createBooking: async (payload: {
    scheduleId: string;
    fromStationId: string;
    toStationId: string;
    seatIds: string[];
    passengers: PassengerPayload[];
    idempotencyKey: string;
    confirmationId?: string;
  }) => {
    const { data } = await apiClient.post<{ data: CreateBookingResult }>('/bookings', payload);
    return data.data;
  },

  listBookings: async (params?: { status?: BookingStatus; page?: number; limit?: number }) => {
    const { data } = await apiClient.get<{
      bookings: BookingDetailDto[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>('/bookings', { params });
    return data;
  },

  getBooking: async (bookingId: string) => {
    const { data } = await apiClient.get<{ data: BookingDetailDto }>(`/bookings/${bookingId}`);
    return data.data;
  },

  cancelBooking: async (bookingId: string) => {
    const { data } = await apiClient.post<{
      data: { bookingId: string; pnr: string; status: string; refundQueued: boolean };
    }>(`/bookings/${bookingId}/cancel`);
    return data.data;
  },

  verifyPayment: async (
    bookingId: string,
    payload: { razorpayPaymentId: string; razorpaySignature: string },
  ) => {
    const { data } = await apiClient.post<{ data: { status: string } }>(
      `/bookings/${bookingId}/verify-payment`,
      payload,
    );
    return data.data;
  },

  sandboxPay: async (bookingId: string) => {
    const { data } = await apiClient.post<{ data: { status: string } }>(
      `/bookings/${bookingId}/sandbox-pay`,
    );
    return data.data;
  },
};
