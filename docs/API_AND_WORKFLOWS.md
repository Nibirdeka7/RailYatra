# Rail Yatra : API, MCP & Agent Workflows Reference

**Document Version:** 1.0
**Status:** Implemented (v0.1.0)
**Product Name:** Rail Yatra
**Companion Docs:** [PRD.md](PRD.md) · [TDD.md](TDD.md) · [EVALUATION.md](EVALUATION.md)

---

## 1. Authentication Methods

requireAuth ([auth.middleware.ts](../backend/src/shared/middleware/auth.middleware.ts)) accepts three credential transports transparently:


| Method                               | Header / Cookie                     | Verification                                                                                                                                       | Use Case                                                                   |
| ------------------------------------ | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| **JWT Access Token (Bearer)**        | Authorization: Bearer JWT           | jwt.verify with JWT_ACCESS_SECRET                                                                                                                  | Web API calls, fetch() SSE streams, scripts                                |
| **JWT Access Token (Cookie)**        | Cookie: accessToken                 | Same verification (set httpOnly on login/verify/refresh)                                                                                           | Same-site browser sessions                                                 |
| **MCP Personal Access Token**        | Authorization: Bearer rg_pat_SECRET | SHA-256 hash lookup in mcp_tokens (revokedAt IS NULL, unexpired); updates lastUsedAt asynchronously                                                | External MCP clients (Claude.ai, Cursor, Inspector)                        |
| **Eval Token Route (Non-Prod Only)** | POST /api/eval/token                | Returns 404 unless ENABLE_EVAL_TOKEN_ROUTE is true and NODE_ENV is not production; creates an isolated synthetic user and returns an rg_pat_ token | Automated eval harness ([runEvals.ts](../backend/tests/evals/runEvals.ts)) |

Refresh tokens rotate on POST /api/users/auth/refresh (persisted in refresh_tokens by tokenJti and deviceId). Presenting a revoked or reused refresh token revokes the entire device token family.

---

## 2. REST API Endpoint Reference

> All endpoints return JSON errors conforming to AppError (statusCode, code, message, optional details) with x-correlation-id echoed on every response. Default backend port in backend/.env.example is 3000.

### Health


| Method & Path | Auth   | Description                                                     |
| ------------- | ------ | --------------------------------------------------------------- |
| GET /health   | Public | Live DB check (200 ok / 503 degraded), uptimeSeconds, timestamp |

### Auth, Profile & MCP Tokens (/api/users)


| Method & Path                         | Auth / Limit         | Request Body / Params                         | Notes                                                                         |
| ------------------------------------- | -------------------- | --------------------------------------------- | ----------------------------------------------------------------------------- |
| POST /api/users/auth/send-otp         | Public · IP 10/hr   | firstName, lastName, email, password (8–128) | Sends 6-digit OTP via jobs (SEND_OTP_EMAIL); returns otpSessionId             |
| POST /api/users/auth/verify-otp       | Public · IP 20/15m  | otp (6 digits), otpSessionId (uuid)           | Creates user, queues SEND_WELCOME_EMAIL, sets auth cookies and returns tokens |
| POST /api/users/auth/login            | Public · IP 20/15m  | email, password                               | Sets accessToken/refreshToken cookies and returns session                     |
| POST /api/users/auth/refresh          | Public · IP 30/15m  | refreshToken? (or cookie)                     | Rotates refresh token with reuse detection                                    |
| POST /api/users/auth/logout           | Public · IP 30/15m  | refreshToken? (or cookie)                     | Revokes refresh token and clears cookies                                      |
| POST /api/users/auth/google-auth      | Public · IP 20/15m  | idToken                                       | Verifies Google OAuth ID token                                                |
| GET /api/users/user/profile           | Auth · User 120/15m | —                                            | Returns authenticated user profile                                            |
| PATCH /api/users/user/profile         | Auth · User 30/15m  | firstName?, lastName? (at least one required) | Updates profile fields                                                        |
| DELETE /api/users/user/profile        | Auth · User 10/hr   | —                                            | Deletes user account                                                          |
| POST /api/users/user/mcp-tokens       | Auth · User 20/hr   | name, expiresInDays? (1–365)                 | Returns plaintext rg_pat_…**once**                                           |
| GET /api/users/user/mcp-tokens        | Auth · User 60/15m  | —                                            | Lists active/revoked token metadata (never plaintext)                         |
| DELETE /api/users/user/mcp-tokens/:id | Auth · User 30/15m  | id (uuid)                                     | Revokes token immediately                                                     |
| POST /api/eval/token                  | Non-prod opt-in      | name?, expiresInDays? (1–30)                 | 404 in production or when flag is false                                       |

### Admin Catalog (/api/admins) — requires ADMIN role (120/15m)


| Method & Path                                | Request Body / Query / Params                                                                | Notes                                                                                    |
| -------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| POST /api/admins/stations                    | name, code (2–10 upper), city, state?, description?                                         | Creates station                                                                          |
| GET /api/admins/stations                     | page=1, limit=50, search                                                                     | Paginated stations list                                                                  |
| GET /api/admins/stations/:stationId          | stationId (uuid)                                                                             | Single station                                                                           |
| POST /api/admins/trains                      | trainNumber, trainName, coachName (default AC), notice?, seats (seatNumber, seatType, price) | Validates unique seatNumber (1–200 seats)                                               |
| GET /api/admins/trains                       | —                                                                                           | Lists trains                                                                             |
| GET /api/admins/trains/:trainId              | trainId (uuid)                                                                               | Train with seats and route                                                               |
| POST /api/admins/trains/:trainId/route       | stations (stationId, sequenceNumber, arrivalTime?, departureTime?, distanceFromOrigin=0)     | Min 2 stops; continuous sequenceNumber from 1                                            |
| POST /api/admins/schedules                   | trainId, departureDate (YYYY-MM-DD)                                                          | Atomically seeds ScheduleInventory, SeatInventory, RouteStop                             |
| GET /api/admins/schedules                    | trainId, status, date                                                                        | Filters ACTIVE / CANCELLED                                                               |
| PUT /api/admins/schedules/:scheduleId/cancel | scheduleId (uuid)                                                                            | Atomically cancels schedule, releases locks, cancels bookings, queues refunds and emails |

### Search (/api/search) — public, IP rate-limited


| Method & Path                | Limit   | Query Params                            | Response Notes                                                                                                                          |
| ---------------------------- | ------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| GET /api/search/autocomplete | 120/min | q (1–80), limit (1–20, default 10)    | pg_trgm fuzzy match + aliases returning stationId, name, code, city, state, description, score                                          |
| GET /api/search/trains       | 60/min  | from, to, date? (YYYY-MM-DD), seatType? | Live segment-accurate seatSummary, fareRange (filtered by seatType), timings, fromSeq, toSeq, distance, sanitized notice, noticeFlagged |

### Inventory (/api/inventory)


| Method & Path                                         | Auth / Limit         | Query Params                                                   | Response Notes                                                            |
| ----------------------------------------------------- | -------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------- |
| GET /api/inventory/schedules/:scheduleId/availability | Public · IP 120/min | —                                                             | Aggregate schedule counts (total, available, locked, booked)              |
| GET /api/inventory/schedules/:scheduleId/seats        | Auth · User 120/min | fromSeq?, toSeq? (paired, fromSeq < toSeq), seatType?, status? | Seat list with half-open interval segmentStatus (AVAILABLE / UNAVAILABLE) |

### Bookings (/api/bookings) — requireAuth


| Method & Path                                | Limit   | Request Body / Query                                                                                     | Response Notes                                                                                                                |
| -------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| POST /api/bookings/preview                   | 60/15m  | scheduleId, fromStationId, toStationId, seatIds (1–6), passengers (1–6, age 1–120, MALE/FEMALE/OTHER) | Returns confirmationId, expiresAt, totalAmount, currency, summary, seats, passengers, seniorBerthSuggestions                  |
| POST /api/bookings                           | 20/15m  | Same as preview plus idempotencyKey (8–128) and optional confirmationId                                 | Holds seats for BOOKING_TTL_SECONDS (600s), creates Razorpay Order and Payment Link, returns pnr, lockExpiresAt, paymentOrder |
| GET /api/bookings                            | 120/15m | status, page=1, limit=10 (max 50)                                                                        | User-scoped paginated history                                                                                                 |
| GET /api/bookings/:bookingId                 | 120/15m | bookingId (uuid)                                                                                         | Live booking, seats, passengers, payment order, refund status, lockExpiresInSeconds                                           |
| POST /api/bookings/:bookingId/cancel         | 20/15m  | bookingId (uuid)                                                                                         | CAS cancel, releases segment locks, queues ISSUE_REFUND if CONFIRMED plus email                                               |
| POST /api/bookings/:bookingId/verify-payment | 30/15m  | razorpayPaymentId, razorpaySignature                                                                     | Path A Checkout verification → promotes hold to CONFIRMED (or late-capture refund)                                           |
| POST /api/bookings/:bookingId/sandbox-pay    | 30/15m  | bookingId (uuid)                                                                                         | Non-prod only (ALLOW_SANDBOX_PAYMENT true and NODE_ENV not production)                                                        |
| GET /api/bookings/:bookingId/events          | 60/15m  | bookingId (uuid)                                                                                         | Live SSE stream subscribed to bookingEvents                                                                                   |

### Payments (/api/payments)


| Method & Path                            | Auth                        | Notes                                                                                                                                                                                                    |
| ---------------------------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST /api/payments/webhooks/razorpay     | HMAC (x-razorpay-signature) | Mounted with express.raw (application/json, 2mb limit)**before** express.json(). Deduplicates via x-razorpay-event-id in webhook_inbox, queues PROCESS_WEBHOOK, returns 200 OK (500 only on DB failure). |
| GET /api/payments/orders/:paymentOrderId | Auth · User 60/15m         | User-scoped payment order status and refunds                                                                                                                                                             |

Handled Razorpay webhook events inside [payment.service.ts](../backend/src/modules/payment/payment.service.ts): payment.captured, payment_link.paid, payment.failed, payment_link.expired, and refund.processed.

### Agent Chat (/api/chat) — requireAuth


| Method & Path                 | Limit  | Payload / Notes                                                                |
| ----------------------------- | ------ | ------------------------------------------------------------------------------ |
| POST /api/chat                | 40/15m | message (1–2000), optional conversationId (uuid) — returns text/event-stream |
| GET /api/chat/:conversationId | 60/15m | Returns persisted LangGraph thread history scoped strictly to req.user.id      |

---

## 3. Remote MCP v2 (/mcp) Integration Guide

![Rail Yatra Stateless MCP v2 Tool Surface](assets/mcp-tool-surface.svg)

### Transport & Security Headers

- **Endpoint:** POST /mcp (stateless 2026-07-28 Streamable HTTP via @modelcontextprotocol/server v2, stateless mode, responseMode auto, no Mcp-Session-Id).
- **Required Header:** Authorization: Bearer RG_PAT_TOKEN (or valid JWT access token).
- **Allowed CORS / Protocol Headers:** Authorization, Content-Type, MCP-Protocol-Version, Mcp-Method, Mcp-Name, x-correlation-id.
- **Rate Limit:** 120 requests per minute keyed by (userId, Mcp-Name).
- **Security Checks:** SDK v2 hostHeaderValidation (ALLOWED_HOSTS) and originValidation (ALLOWED_ORIGINS). tools/list advertises a private 60000ms cache hint.

### Exact 8 MCP Tools


| Tool Name             | Tier / Hints                  | Required / Key Inputs                                                                                   | Structured Output Highlights                                                                                                        |
| --------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| autocomplete_stations | Read-only · idempotent       | q, limit=10                                                                                             | query, suggestions (stationId, name, code, city, state, description, score)                                                         |
| search_trains         | Read-only · idempotent       | from, to, date?, seatType?                                                                              | from, to, date, count, trains (scheduleId, fromSeq, toSeq, distance, fareRange, seatSummary, notice, sanitizedFlag)                 |
| get_available_seats   | Read-only · idempotent       | scheduleId, fromSeq?, toSeq?, seatType?                                                                 | scheduleId, totalSeats, availableCount, seats (seatId, seatNumber, seatType, price, status, segmentStatus)                          |
| preview_booking       | Read-only hint (mints handle) | scheduleId, fromStationId, toStationId, seatIds (1–6), passengers (1–6)                               | confirmationId, expiresAt, totalAmount, currency, summary, seats, passengers, seniorBerthSuggestions                                |
| create_booking        | Mutating · idempotent        | confirmationId (required), scheduleId, fromStationId, toStationId, seatIds, passengers, idempotencyKey? | bookingId, pnr, status, totalAmount, currency, lockExpiresAt, paymentStatus, paymentLinkUrl, webUrl                                 |
| get_booking_details   | Read-only · idempotent       | bookingId                                                                                               | bookingId, pnr, status, paymentStatus, paymentLinkUrl, refundStatus, lockExpiresAt, lockExpiresInSeconds, seats, passengers, webUrl |
| list_my_bookings      | Read-only · idempotent       | status?, page=1, limit=10 (max 50)                                                                      | bookings, pagination (page, limit, total, totalPages)                                                                               |
| cancel_booking        | Destructive                   | bookingId, confirmCancellation true (literal), reason?                                                  | bookingId, pnr, status, refundQueued, reason                                                                                        |

All errors return isError true with JSON text containing error, code, statusCode, message, and recovery guidance.

### JSON-RPC preview_booking → create_booking Sequence

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "preview_booking",
    "arguments": {
      "scheduleId": "<SCHEDULE_UUID>",
      "fromStationId": "<FROM_STATION_UUID>",
      "toStationId": "<TO_STATION_UUID>",
      "seatIds": ["<SEAT_UUID>"],
      "passengers": [{ "name": "Asha Verma", "age": 65, "gender": "FEMALE" }]
    }
  }
}
```

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "method": "tools/call",
  "params": {
    "name": "create_booking",
    "arguments": {
      "confirmationId": "<CONFIRMATION_UUID_FROM_PREVIEW>",
      "scheduleId": "<SCHEDULE_UUID>",
      "fromStationId": "<FROM_STATION_UUID>",
      "toStationId": "<TO_STATION_UUID>",
      "seatIds": ["<SEAT_UUID>"],
      "passengers": [{ "name": "Asha Verma", "age": 65, "gender": "FEMALE" }]
    }
  }
}
```

### MCP Inspector CLI

```bash
npx @modelcontextprotocol/inspector http://localhost:3000/mcp \
  --header "Authorization: Bearer <RG_PAT_TOKEN>"
```

### Claude.ai / Cursor Remote Connector Config

```json
{
  "mcpServers": {
    "Rail Yatra": {
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer <RG_PAT_TOKEN>"
      }
    }
  }
}
```

---

## 4. SSE Streaming Protocol

Wire format ([sse.ts](../backend/src/modules/agent/streaming/sse.ts)):

```text
event: <event_type>
data: <json_payload>

: keep-alive   # emitted every 15s
```

### POST /api/chat Events ([eventMapper.ts](../backend/src/modules/agent/streaming/eventMapper.ts))


| Event           | Payload Shape                                                                                         | UI Consumer                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| session         | conversationId                                                                                        | Emitted immediately after headers so clients retain thread ID even if a turn errors |
| token           | text                                                                                                  | Streaming Markdown reply in AssistantPanel (reasoning/wrapper tags stripped)        |
| tool_start      | name, args                                                                                            | Pending row in ToolTraceList                                                        |
| tool_end        | name, args, latencyMs, sanitizedFlag, blocked, isError?, errorCode?, reason?                          | Shield badge if sanitizedFlag, block alert if blocked                               |
| preview_ready   | preview_booking structured output                                                                     | Renders BookingPreviewCard with Confirm and hold seats action                       |
| payment_ready   | bookingId, pnr, amount, currency, lockExpiresAt, razorpayOrderId, paymentLinkUrl, webUrl, sandboxMode | Renders PaymentReadyCard with 10-min countdown and checkout                         |
| booking_updated | Updated booking summary object                                                                        | Refreshes booking status indicators                                                 |
| usage           | inputTokens, outputTokens, totalTokens, estimatedCostUsd                                              | Renders UsageCaption                                                                |
| done            | conversationId, reply, toolSteps                                                                      | Persists thread ID and stops stream spinner                                         |
| error           | code, message                                                                                         | Inline error toast / fallback banner                                                |

### GET /api/bookings/:bookingId/events

Streams JSON updates published via bookingEvents (Redis Pub/Sub when REDIS_URL is configured, or in-process EventEmitter fallback):

```json
{
  "bookingId": "<UUID>",
  "userId": "<UUID>",
  "pnr": "RG48291037",
  "status": "CONFIRMED",
  "reason": null,
  "timestamp": "2026-12-30T06:30:00.000Z"
}
```

---

## 5. Razorpay Webhook Verification Snippet

Matches the exact implementation in [payment.gateway.ts](../backend/src/modules/payment/gateways/payment.gateway.ts) and [razorpay.gateway.ts](../backend/src/modules/payment/gateways/razorpay.gateway.ts). express.raw (application/json, 2mb limit) **must** run before express.json():

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';

const HEX_PATTERN = /^[0-9a-fA-F]+$/;

export function verifyRazorpayWebhook(
  rawBody: Buffer,
  providedSignature: string,
  webhookSecret: string,
): boolean {
  const expected = createHmac('sha256', webhookSecret).update(rawBody).digest('hex');

  if (
    expected.length === 0 ||
    expected.length !== providedSignature.length ||
    expected.length % 2 !== 0 ||
    !HEX_PATTERN.test(expected) ||
    !HEX_PATTERN.test(providedSignature)
  ) {
    return false;
  }

  return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(providedSignature, 'hex'));
}
```

---

## 6. Frontend Architecture & UX Reference

### Routes ([index.tsx](../frontend/src/router/index.tsx))


| Path                 | Guard              | Page              | Key Features                                                                             |
| -------------------- | ------------------ | ----------------- | ---------------------------------------------------------------------------------------- |
| /login               | Public             | LoginPage         | Split-screen obsidian panel, 6-box OtpInput, password login, Google OAuth                |
| /                    | Public             | HomePage          | Floating SearchForm (pg_trgm autocomplete), assistant trigger, recent bookings           |
| /search              | Public             | SearchPage        | Inline search bar, berth filter chips, sort, sanitized notice indicator                  |
| /seats/:scheduleId   | ProtectedRoute     | SeatSelectionPage | Interactive CoachMap schematic with half-open segment availability                       |
| /booking             | ProtectedRoute     | BookingPage       | Calls POST /api/bookings/preview before createBooking (up to 6 passengers)               |
| /bookings            | ProtectedRoute     | MyBookingsPage    | Paginated booking history with status filter                                             |
| /bookings/:bookingId | ProtectedRoute     | BookingDetailPage | Print-ready boarding-pass e-ticket and live useBookingEvents SSE stream                  |
| /settings            | ProtectedRoute     | SettingsPage      | Profile editor (PATCH /api/users/user/profile) and MCP PAT copy-once manager             |
| /assistant           | ProtectedRoute     | AssistantPage     | Full-page conversational workspace (ToolTraceList, BookingPreviewCard, PaymentReadyCard) |
| /admin               | AdminRoute (ADMIN) | AdminPage         | Stations, trains, routes, schedules and schedule cancellation                            |
| *                    | Public             | NotFoundPage      | Clean 404 fallback                                                                       |

### Design Tokens ([index.css](../frontend/src/index.css) — Tailwind CSS v4)

- **Typography:** Plus Jakarta Sans (display), Inter (body), JetBrains Mono (codes, PNRs, train numbers, mono badges), tabular numerals.
- **Palette:** Canvas #F6F7F9, Surface #FFFFFF, Subtle #F1F3F6, Border #E3E7ED, Ink #0B1220, Secondary #475467, Muted #667085, Cobalt active #1D4ED8 / soft #EFF6FF / border #BFDBFE, Open #047857 / #ECFDF5, Warn #B45309 / #FFFBEB, Danger #B91C1C / #FEF2F2, Booked hatched berth #E4E7EC.
- **Key UX Plumbing:**
  - [client.ts](../frontend/src/api/client.ts): Axios interceptor with single-flight 401 refresh-token queue.
  - [sse.ts](../frontend/src/api/sse.ts): fetch() ReadableStream SSE client supporting Authorization Bearer headers and AbortController.
  - AssistantDrawer: Global Cmd+K slide-over drawer synced with /assistant via assistant.store.ts.
  - Print layout: Hides chrome, removes ticket cutouts, preserves dark boarding-pass band.

---

## 7. 1-Minute curl Walkthrough

Assume the backend is running on http://localhost:3000 (with seeded DB).

```bash
# 1. Health check
curl -s http://localhost:3000/health

# 2. Fuzzy station autocomplete (handles typos)
curl -s "http://localhost:3000/api/search/autocomplete?q=dehli"

# 3. Search trains (replace date with tomorrow YYYY-MM-DD)
curl -s "http://localhost:3000/api/search/trains?from=dehli&to=kanpur&date=2026-12-31"

# 4. Log in with seeded user (replace credentials with your seeded env values)
curl -s -X POST http://localhost:3000/api/users/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"<USER_EMAIL>","password":"<USER_PASSWORD>"}'

# 5. Fetch available seats for a schedule segment
curl -s "http://localhost:3000/api/inventory/schedules/<SCHEDULE_UUID>/seats?fromSeq=1&toSeq=2" \
  -H "Authorization: Bearer <ACCESS_TOKEN>"

# 6. Preview booking (mints 5-minute single-use confirmationId)
curl -s -X POST http://localhost:3000/api/bookings/preview \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -d '{
    "scheduleId": "<SCHEDULE_UUID>",
    "fromStationId": "<FROM_UUID>",
    "toStationId": "<TO_UUID>",
    "seatIds": ["<SEAT_UUID>"],
    "passengers": [{"name":"Asha Verma","age":65,"gender":"FEMALE"}]
  }'

# 7. Create booking (holds seat for 10 min; returns PNR + Razorpay Order/Link)
curl -s -X POST http://localhost:3000/api/bookings \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -d '{
    "confirmationId": "<CONFIRMATION_UUID>",
    "idempotencyKey": "cli-walkthrough-0001",
    "scheduleId": "<SCHEDULE_UUID>",
    "fromStationId": "<FROM_UUID>",
    "toStationId": "<TO_UUID>",
    "seatIds": ["<SEAT_UUID>"],
    "passengers": [{"name":"Asha Verma","age":65,"gender":"FEMALE"}]
  }'

# 8. Watch live SSE booking status transitions
curl -N http://localhost:3000/api/bookings/<BOOKING_UUID>/events \
  -H "Authorization: Bearer <ACCESS_TOKEN>"
```
