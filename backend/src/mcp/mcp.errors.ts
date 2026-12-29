import type { CallToolResult } from '@modelcontextprotocol/server';
import { AppError, ERROR_CODES } from '../shared/errors.js';

const RECOVERY_HINTS: Record<string, string> = {
  [ERROR_CODES.SEATS_LOCKED]:
    'Another request is currently locking one or more selected seats. Retry in a few seconds or choose alternate seats from get_available_seats.',
  [ERROR_CODES.SEATS_UNAVAILABLE]:
    'One or more selected seats are already booked or held for an overlapping segment. Call get_available_seats for the same segment and pick available seats.',
  [ERROR_CODES.CONFIRMATION_EXPIRED]:
    'Your 5-minute booking confirmation expired. Call preview_booking again to obtain a fresh confirmationId and ask the user to confirm.',
  [ERROR_CODES.CONFIRMATION_INVALID]:
    'confirmationId is missing, already used, belongs to another user, or does not match the payload. Call preview_booking with the exact booking parameters first.',
  [ERROR_CODES.STALE_STATE]:
    'The booking or schedule state changed concurrently. Call get_booking_details or search_trains to refresh before retrying.',
  [ERROR_CODES.BOOKING_NOT_FOUND]:
    'No booking was found for your account with that ID. Call list_my_bookings to verify the bookingId.',
  [ERROR_CODES.BOOKING_INVALID_STATE]:
    'This booking cannot transition from its current status. Call get_booking_details to inspect the current state.',
  [ERROR_CODES.VALIDATION_ERROR]:
    'Check the tool arguments and retry with valid UUIDs, dates (YYYY-MM-DD), passenger ages (1-120), and 1-6 matching seats/passengers.',
  [ERROR_CODES.RATE_LIMITED]:
    'Rate limit exceeded for this tool. Wait briefly before retrying.',
  [ERROR_CODES.PAYMENT_FAILED]:
    'The payment gateway could not create the order or link. Retry create_booking with a new confirmationId or try again shortly.',
  [ERROR_CODES.MCP_UNAUTHORIZED]:
    'Verify your Bearer JWT or rg_pat_ MCP token is valid and not revoked.',
};

export function toMcpErrorResult(err: unknown): CallToolResult {
  if (err instanceof AppError) {
    const recovery =
      RECOVERY_HINTS[err.code] ?? 'Review the error message and adjust your request before retrying.';

    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            error: true,
            code: err.code,
            statusCode: err.statusCode,
            message: err.message,
            recovery,
          }),
        },
      ],
    };
  }

  const message = err instanceof Error ? err.message : 'Unexpected server error';
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: JSON.stringify({
          error: true,
          code: ERROR_CODES.SERVER_ERROR,
          statusCode: 500,
          message,
          recovery: 'An internal error occurred. Retry the request once or check server logs.',
        }),
      },
    ],
  };
}
