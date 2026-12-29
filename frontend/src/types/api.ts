export type SeatType = 'LOWER' | 'MIDDLE' | 'UPPER' | 'SIDE_LOWER' | 'SIDE_UPPER';
export type SeatStatus = 'AVAILABLE' | 'LOCKED' | 'BOOKED' | 'CANCELLED';
export type SegmentSeatStatus = 'AVAILABLE' | 'UNAVAILABLE';
export type Gender = 'MALE' | 'FEMALE' | 'OTHER';
export type UserRole = 'USER' | 'ADMIN';
export type ScheduleStatus = 'ACTIVE' | 'CANCELLED';
export type BookingStatus =
  | 'PAYMENT_PENDING'
  | 'CONFIRMING'
  | 'CONFIRMED'
  | 'CANCELLING'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED';

export interface UserProfile {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  emailVerified: boolean;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSessionDto {
  accessToken: string;
  refreshToken: string;
  user: UserProfile;
}

export interface McpTokenSummary {
  id: string;
  name: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface CreatedMcpToken extends McpTokenSummary {
  token: string;
}

export interface StationSuggestion {
  stationId: string;
  name: string;
  code: string;
  city: string;
  state: string | null;
  description?: string | null;
  score: number;
}

export interface SeatTypeBucket {
  total: number;
  available: number;
  minPrice: number | null;
  maxPrice: number | null;
}

export interface SearchTrainItem {
  scheduleId: string;
  trainId: string;
  trainNumber: string;
  trainName: string;
  coachName: string;
  departureDate: string;
  status: ScheduleStatus;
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
  timings?: {
    departureTime: string | null;
    arrivalTime: string | null;
  };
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
    byType?: Record<SeatType, SeatTypeBucket>;
  };
  notice: string | null;
  noticeFlagged: boolean;
}

export interface SearchTrainsResponse {
  from: { id: string; name: string; code: string; resolved?: string } | null;
  to: { id: string; name: string; code: string; resolved?: string } | null;
  date: string;
  count: number;
  message?: string;
  trains: SearchTrainItem[];
}

export interface SeatItem {
  seatId: string;
  seatNumber: number;
  seatType: SeatType;
  price: string;
  status: SeatStatus;
  lockExpiresAt?: string | null;
  segmentStatus?: SegmentSeatStatus;
}

export interface ScheduleAvailability {
  scheduleId: string;
  trainId: string;
  trainNumber: string;
  trainName: string;
  departureDate: string;
  status: ScheduleStatus;
  totalSeats: number;
  available: number;
  locked: number;
  booked: number;
}

export interface ScheduleSeatsResponse {
  scheduleId: string;
  fromSeq?: number;
  toSeq?: number;
  totalSeats: number;
  seats: SeatItem[];
}

export interface PassengerPayload {
  name: string;
  age: number;
  gender: Gender;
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

export interface RefundDto {
  id: string;
  status: string;
  amount: string;
  reason: string | null;
  gatewayRefundId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface PaymentOrderDto {
  id?: string;
  paymentOrderId?: string;
  status: string;
  gatewayProvider?: string;
  keyId?: string | null;
  gatewayOrderId: string | null;
  gatewayPaymentId?: string | null;
  gatewayPaymentLinkId?: string | null;
  gatewayPaymentLinkUrl: string | null;
  amount: string;
  currency: string;
  refunds?: RefundDto[];
}

export interface BookingDetailDto {
  id: string;
  pnr: string;
  status: BookingStatus;
  scheduleId: string;
  trainId?: string;
  trainNumber: string;
  trainName: string;
  departureDate: string;
  totalAmount: string;
  seatCount: number;
  fromStation: { id: string; name: string; code: string } | null;
  toStation: { id: string; name: string; code: string } | null;
  fromSeq: number | null;
  toSeq: number | null;
  paymentOrderId?: string | null;
  paymentOrder?: PaymentOrderDto | null;
  lockExpiresAt?: string | null;
  lockExpiresInSeconds?: number | null;
  failureReason?: string | null;
  seats: Array<{ seatId: string; seatNumber: number; seatType: SeatType; price: string }>;
  passengers: Array<{ id?: string; name: string; age: number; gender: string; seatId?: string | null }>;
  createdAt: string;
  updatedAt?: string;
}

export interface ListBookingsResponse {
  bookings: BookingDetailDto[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CreateBookingResult {
  bookingId: string;
  pnr: string;
  status: BookingStatus;
  totalAmount: string;
  currency: string;
  lockExpiresAt: string;
  seats: Array<{ seatId: string; seatNumber: number; seatType: SeatType; price: string }>;
  passengers: Array<{ name: string; age: number; gender: string; seatId: string | null }>;
  paymentOrder: PaymentOrderDto;
}

export interface PaginationDto {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AdminStation {
  id: string;
  name: string;
  code: string;
  city: string;
  state: string | null;
  description: string | null;
  createdAt?: string;
}

export interface AdminSeat {
  id: string;
  seatNumber: number;
  seatType: SeatType;
  price: string;
}

export interface AdminRouteStation {
  id: string;
  sequenceNumber: number;
  arrivalTime: string | null;
  departureTime: string | null;
  distanceFromOrigin: number;
  station: AdminStation;
}

export interface AdminTrain {
  id: string;
  trainNumber: string;
  trainName: string;
  coachName: string;
  totalSeats: number;
  notice: string | null;
  seats: AdminSeat[];
  route: {
    id: string;
    routeStations: AdminRouteStation[];
  } | null;
}

export interface AdminSchedule {
  id: string;
  trainId: string;
  departureDate: string;
  status: ScheduleStatus;
  inventory?: {
    totalSeats: number;
    available: number;
    locked: number;
    booked: number;
    status: ScheduleStatus;
  } | null;
  train?: AdminTrain;
}

export interface LiveBookingUpdateEvent {
  bookingId: string;
  userId?: string;
  pnr?: string;
  status: BookingStatus | string;
  lockExpiresInSeconds?: number | null;
  reason?: string | null;
  timestamp?: string;
}

export interface ChatHistoryMessageDto {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatHistoryResponse {
  conversationId: string;
  messages: ChatHistoryMessageDto[];
  activeConfirmation: {
    confirmationId: string;
    expiresAt: string;
    used: boolean;
    totalAmount: string;
  } | null;
}

export interface ToolTraceItem {
  id: string;
  name: string;
  args: Record<string, unknown>;
  latencyMs?: number;
  sanitizedFlag?: boolean;
  blocked?: boolean;
  isError?: boolean;
  errorCode?: string;
  reason?: string;
}

export interface PreviewArtifact {
  confirmationId: string;
  expiresAt: string;
  totalAmount: string;
  currency: string;
  summary: {
    trainNumber: string;
    trainName: string;
    departureDate: string;
    fromStation: { name: string; code: string; sequenceNumber?: number };
    toStation: { name: string; code: string; sequenceNumber?: number };
  };
  seats: Array<{
    seatId: string;
    seatNumber: number;
    seatType: string;
    price: string;
    passengerName: string;
  }>;
  passengers?: PassengerPayload[];
  seniorBerthSuggestions?: Array<{ seatNumber: number; seatType: string; price?: string }>;
}

export interface PaymentReadyArtifact {
  bookingId: string;
  pnr: string;
  amount: string;
  currency: string;
  lockExpiresAt: string;
  razorpayOrderId: string | null;
  paymentLinkUrl: string | null;
  webUrl: string | null;
  sandboxMode: boolean;
}

export interface UsageArtifact {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
}
