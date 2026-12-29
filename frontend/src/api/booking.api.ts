import { apiClient } from './client';
import type {
  BookingDetailDto,
  BookingPreviewResponse,
  BookingStatus,
  CreateBookingResult,
  ListBookingsResponse,
  PassengerPayload,
} from '../types/api';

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
    const { data } = await apiClient.get<ListBookingsResponse>('/bookings', { params });
    return data;
  },

  getBooking: async (bookingId: string) => {
    const { data } = await apiClient.get<{ data: BookingDetailDto }>(`/bookings/${bookingId}`);
    return data.data;
  },

  cancelBooking: async (bookingId: string) => {
    const { data } = await apiClient.post<{
      data: { bookingId: string; pnr: string; status: BookingStatus; refundQueued: boolean };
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
