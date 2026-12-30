import { env } from '../../config/env.js';

function escapeHtml(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) {
    return '';
  }
  return String(raw)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatDate(value: string | Date | null | undefined): string {
  if (!value) {
    return '';
  }
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return escapeHtml(String(value));
  }
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function wrapLayout(title: string, bodyHtml: string): string {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 10px; background: #ffffff;">
      <div style="text-align: center; margin-bottom: 20px;">
        <h2 style="color: #0B1220; margin: 0;">Rail Yatra</h2>
        <p style="margin: 6px 0 0; color: #475467; font-size: 14px;">${escapeHtml(title)}</p>
      </div>
      ${bodyHtml}
      <hr style="border: none; border-top: 1px solid #E3E7ED; margin: 24px 0;" />
      <p style="font-size: 13px; color: #667085; text-align: center; margin: 0;">
        Safe Journey.<br />
        <strong style="color: #0B1220;">Team Rail Yatra</strong>
      </p>
    </div>
  `;
}

export function getOtpTemplate(otp: string, ttlMinutes: number): string {
  return wrapLayout(
    'Verification Code',
    `
      <p style="font-size: 16px; color: #111827;">Hi,</p>
      <p style="font-size: 15px; color: #374151;">
        Welcome to <strong>Rail Yatra</strong>. Use the verification code below to complete your sign-up:
      </p>
      <div style="text-align: center; margin: 28px 0;">
        <div style="display: inline-block; padding: 14px 28px; font-size: 32px; letter-spacing: 8px; font-weight: bold; background: #EFF6FF; border-radius: 8px; color: #1D4ED8; border: 1px solid #BFDBFE;">
          ${escapeHtml(otp)}
        </div>
      </div>
      <p style="font-size: 14px; color: #4B5563;">
        This code expires in <strong>${escapeHtml(ttlMinutes)} minutes</strong>. If you didn't request this, you can safely ignore this email.
      </p>
    `,
  );
}

export function getWelcomeTemplate(firstName: string): string {
  const loginUrl = `${env.FRONTEND_URL.replace(/\/$/, '')}/login`;
  return wrapLayout(
    'Welcome Aboard',
    `
      <p style="font-size: 16px; color: #111827;">Hi <strong>${escapeHtml(firstName)}</strong>,</p>
      <p style="font-size: 15px; color: #374151;">
        Welcome to <strong>Rail Yatra</strong>. Your email is verified and your account is ready for train bookings.
      </p>
      <div style="text-align: center; margin: 24px 0;">
        <a href="${escapeHtml(loginUrl)}" style="display: inline-block; padding: 12px 24px; background: #0B1220; color: #ffffff; font-size: 15px; font-weight: bold; text-decoration: none; border-radius: 6px;">
          Open Rail Yatra
        </a>
      </div>
      <p style="font-size: 14px; color: #475467;">
        If you did not create this account, please contact Rail Yatra support immediately.
      </p>
    `,
  );
}

export interface BookingTemplateData {
  bookingId: string;
  pnr?: string;
  firstName?: string;
  trainName?: string;
  trainNumber?: string;
  fromStationName?: string | null;
  toStationName?: string | null;
  departureDate?: string | Date;
  totalAmount?: string | number;
  refundAmount?: string | number;
  reason?: string;
  seats?: Array<{ seatNumber: number; seatType: string; price: string | number }>;
  passengers?: Array<{ name: string; age: number; gender: string }>;
}

const FAILURE_REASON_MESSAGES: Record<string, string> = {
  payment_failed: 'Your payment could not be processed.',
  confirm_seats_failed: 'We could not confirm your seats.',
  booking_timeout: 'Your booking hold expired before payment was completed.',
};

const CANCELLATION_REASON_MESSAGES: Record<string, string> = {
  user_cancelled: 'You requested to cancel this booking.',
  schedule_cancelled: 'The train schedule for this booking was cancelled by Rail Yatra.',
};

export function getBookingConfirmedTemplate(data: BookingTemplateData): string {
  const bookingsUrl = `${env.FRONTEND_URL.replace(/\/$/, '')}/bookings/${encodeURIComponent(data.bookingId)}`;
  const seatsHtml =
    data.seats && data.seats.length > 0
      ? `<div style="margin: 16px 0;"><h3 style="color: #111827; font-size: 15px;">Seats</h3>${data.seats
          .map(
            (s) =>
              `<p style="margin: 4px 0; color: #374151;">Seat ${escapeHtml(s.seatNumber)} — ${escapeHtml(s.seatType)} (₹${escapeHtml(s.price)})</p>`,
          )
          .join('')}</div>`
      : '';

  const passengersHtml =
    data.passengers && data.passengers.length > 0
      ? `<div style="margin: 16px 0;"><h3 style="color: #111827; font-size: 15px;">Passengers</h3>${data.passengers
          .map(
            (p, i) =>
              `<p style="margin: 4px 0; color: #374151;">${i + 1}. ${escapeHtml(p.name)} (${escapeHtml(p.age)} yrs, ${escapeHtml(p.gender)})</p>`,
          )
          .join('')}</div>`
      : '';

  return wrapLayout(
    'Booking Confirmed',
    `
      <p style="font-size: 16px; color: #111827;">Hi ${data.firstName ? `<strong>${escapeHtml(data.firstName)}</strong>` : 'there'},</p>
      <p style="font-size: 15px; color: #374151;">Your Rail Yatra booking has been confirmed.</p>
      <div style="background: #EFF6FF; padding: 14px; border-radius: 8px; margin: 18px 0;">
        ${data.pnr ? `<p style="margin: 4px 0;"><strong>PNR:</strong> ${escapeHtml(data.pnr)}</p>` : ''}
        <p style="margin: 4px 0;"><strong>Booking ID:</strong> ${escapeHtml(data.bookingId)}</p>
        ${data.trainName ? `<p style="margin: 4px 0;"><strong>Train:</strong> ${escapeHtml(data.trainName)} (${escapeHtml(data.trainNumber)})</p>` : ''}
      </div>
      <div style="margin: 16px 0; color: #374151;">
        ${data.fromStationName ? `<p style="margin: 6px 0;"><strong>From:</strong> ${escapeHtml(data.fromStationName)}</p>` : ''}
        ${data.toStationName ? `<p style="margin: 6px 0;"><strong>To:</strong> ${escapeHtml(data.toStationName)}</p>` : ''}
        ${data.departureDate ? `<p style="margin: 6px 0;"><strong>Date:</strong> ${formatDate(data.departureDate)}</p>` : ''}
        ${data.totalAmount !== undefined ? `<p style="margin: 6px 0;"><strong>Amount Paid:</strong> ₹${escapeHtml(data.totalAmount)}</p>` : ''}
      </div>
      ${seatsHtml}
      ${passengersHtml}
      <div style="text-align: center; margin: 22px 0;">
        <a href="${escapeHtml(bookingsUrl)}" style="display: inline-block; padding: 10px 20px; background: #0B1220; color: #ffffff; text-decoration: none; border-radius: 6px; font-weight: bold;">
          View Ticket
        </a>
      </div>
    `,
  );
}

export function getBookingFailedTemplate(data: BookingTemplateData): string {
  const friendlyReason =
    (data.reason && FAILURE_REASON_MESSAGES[data.reason]) || 'Your booking could not be completed.';

  return wrapLayout(
    'Booking Unsuccessful',
    `
      <p style="font-size: 16px; color: #111827;">Hi ${data.firstName ? `<strong>${escapeHtml(data.firstName)}</strong>` : 'there'},</p>
      <p style="font-size: 15px; color: #374151;">We were unable to complete your Rail Yatra booking.</p>
      <div style="background: #FEF2F2; padding: 14px; border-radius: 8px; margin: 18px 0;">
        ${data.pnr ? `<p style="margin: 4px 0;"><strong>PNR:</strong> ${escapeHtml(data.pnr)}</p>` : ''}
        <p style="margin: 4px 0;"><strong>Booking ID:</strong> ${escapeHtml(data.bookingId)}</p>
        <p style="margin: 4px 0;"><strong>Reason:</strong> ${escapeHtml(friendlyReason)}</p>
      </div>
      <p style="font-size: 14px; color: #4B5563;">
        If any amount was debited, an automatic refund will be issued to your original payment method.
      </p>
    `,
  );
}

export function getBookingCancelledTemplate(data: BookingTemplateData): string {
  const friendlyReason =
    (data.reason && CANCELLATION_REASON_MESSAGES[data.reason]) ||
    'Your booking has been cancelled.';
  const numericRefund = data.refundAmount !== undefined ? Number(data.refundAmount) : 0;
  const refundLine =
    numericRefund > 0
      ? `A refund of <strong>₹${escapeHtml(data.refundAmount)}</strong> has been initiated and will be credited within 5–7 business days.`
      : 'No refund is applicable for this cancellation.';

  return wrapLayout(
    'Booking Cancelled',
    `
      <p style="font-size: 16px; color: #111827;">Hi ${data.firstName ? `<strong>${escapeHtml(data.firstName)}</strong>` : 'there'},</p>
      <p style="font-size: 15px; color: #374151;">Your Rail Yatra booking has been cancelled.</p>
      <div style="background: #F3F4F6; padding: 14px; border-radius: 8px; margin: 18px 0;">
        ${data.pnr ? `<p style="margin: 4px 0;"><strong>PNR:</strong> ${escapeHtml(data.pnr)}</p>` : ''}
        <p style="margin: 4px 0;"><strong>Booking ID:</strong> ${escapeHtml(data.bookingId)}</p>
        <p style="margin: 4px 0;"><strong>Reason:</strong> ${escapeHtml(friendlyReason)}</p>
      </div>
      <p style="font-size: 14px; color: #4B5563;">${refundLine}</p>
    `,
  );
}
