import type { BookingStatus, SeatType } from '../types/api';

export const MAX_SEATS_PER_BOOKING = 6;

export const SEAT_TYPES: readonly SeatType[] = [
  'LOWER',
  'MIDDLE',
  'UPPER',
  'SIDE_LOWER',
  'SIDE_UPPER',
] as const;

export const SEAT_TYPE_LABELS: Record<SeatType, string> = {
  LOWER: 'Lower',
  MIDDLE: 'Middle',
  UPPER: 'Upper',
  SIDE_LOWER: 'Side Lower',
  SIDE_UPPER: 'Side Upper',
};

export const SEAT_TYPE_CODES: Record<SeatType, string> = {
  LOWER: 'LB',
  MIDDLE: 'MB',
  UPPER: 'UB',
  SIDE_LOWER: 'SL',
  SIDE_UPPER: 'SU',
};

export const BOOKING_STATUS_META: Record<
  BookingStatus,
  { label: string; tone: 'open' | 'warn' | 'danger' | 'neutral' }
> = {
  CONFIRMED: { label: 'Confirmed', tone: 'open' },
  PAYMENT_PENDING: { label: 'Payment pending', tone: 'warn' },
  CONFIRMING: { label: 'Confirming', tone: 'warn' },
  CANCELLING: { label: 'Cancelling', tone: 'danger' },
  FAILED: { label: 'Failed', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
  EXPIRED: { label: 'Expired', tone: 'neutral' },
};
