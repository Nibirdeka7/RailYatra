export type SeatType = 'LOWER' | 'MIDDLE' | 'UPPER' | 'SIDE_LOWER' | 'SIDE_UPPER';

export type BookingStatus =
  | 'PAYMENT_PENDING'
  | 'CONFIRMING'
  | 'CONFIRMED'
  | 'CANCELLING'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED';

export type UserRole = 'USER' | 'ADMIN';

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

export const SEAT_STATUS_COLORS: Record<string, string> = {
  AVAILABLE: 'bg-green-500 text-white hover:bg-green-600',
  LOCKED: 'bg-yellow-500 text-white cursor-not-allowed',
  BOOKED: 'bg-red-400 text-white cursor-not-allowed',
  UNAVAILABLE: 'bg-gray-300 text-gray-500 cursor-not-allowed',
  SELECTED: 'bg-primary-700 text-white ring-2 ring-accent-500',
};

export const BOOKING_STATUS_COLORS: Record<BookingStatus | string, string> = {
  PAYMENT_PENDING: 'bg-orange-100 text-orange-800',
  CONFIRMING: 'bg-blue-100 text-blue-800',
  CONFIRMED: 'bg-green-100 text-green-800',
  CANCELLING: 'bg-red-100 text-red-800',
  FAILED: 'bg-red-100 text-red-800',
  CANCELLED: 'bg-gray-100 text-gray-800',
  EXPIRED: 'bg-gray-200 text-gray-700',
};

export const MAX_SEATS_PER_BOOKING = 6;
