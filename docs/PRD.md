# Rail Yatra : Product Requirements Document (PRD)

**Document Version:** 1.0
**Status:** Implemented (v0.1.0)
**Product Name:** Rail Yatra
**Companion Docs:** [TDD.md](TDD.md) · [API_AND_WORKFLOWS.md](API_AND_WORKFLOWS.md) · [EVALUATION.md](EVALUATION.md)

---

## 1. Overview & Vision

**Rail Yatra** is an AI-native railway booking platform built for Indian rail journeys. Travelers can discover routes, inspect live segment-aware coach berths, lock seats without double-booking races, complete checkout via Razorpay, and manage bookings in three synchronized ways:

1. **Direct Web Workspace (frontend/)** — Fuzzy station search, interactive coach schematic, 5-minute fare preview, boarding-pass e-ticket with live SSE status updates, and print-ready layout.
2. **Built-in Conversational Booking Assistant (/assistant and Cmd+K Drawer)** — Stateful English and Hinglish booking agent powered by **LangGraph.js** and **AWS Bedrock (ChatBedrockConverse)** that invokes the platform's own /mcp server in-process.
3. **External MCP Clients (Claude.ai, Cursor, MCP Inspector)** — Remote stateless **MCP v2 (2026-07-28)** endpoint at POST /mcp authenticated with user-issued personal access tokens (rg_pat_…).

**Vision:** Natural-language travel booking should feel effortless without ever trusting an LLM with money, seat inventory, user identity, or destructive actions. Every conversational or external MCP action funnels through the exact same Zod-validated schemas, single-use confirmation handles, and PostgreSQL ACID invariants as the web UI.

![Rail Yatra Product Demo](assets/demo.gif)

---

## 2. Goals & Non-Goals

### Goals

- **AI-Native Parity:** Web assistant and external MCP clients execute the exact same 8 tool contracts against the same core services with zero duplicated business logic.
- **Natural English & Hinglish Discovery:** Handle colloquial queries (such as "kal delhi se kanpur subah AC lower berth chahiye") and misspelled station names (dehli, banglore, guwhati, howra) via PostgreSQL pg_trgm and normalized aliases.
- **Deterministic Booking Safety:** Enforce a mandatory preview_booking → explicit user confirmation → create_booking flow in **both** backend code (BookingConfirmation SHA-256 single-use handle) and agent graph routing (confirmationGate).
- **Mathematical Concurrency Correctness:** Allow simultaneous non-overlapping segment bookings (1→3 and 3→5) on the same seat while making overlapping double-bookings (1→3 and 2→4) impossible at the PostgreSQL layer via EXCLUDE USING GIST.
- **Managed Cloud Portability:** Run as two lightweight Node.js entrypoints (server.ts and worker.ts) backed by managed Neon PostgreSQL, optional Upstash Redis, AWS Bedrock, Razorpay, and SendGrid.

### Non-Goals

- **Live Indian Railways / IRCTC API Integration:** All stations, trains, schedules, and PNRs (RG + 8 digits) are self-contained platform data.
- **Multi-Coach Dynamic Train Graphs:** Each seeded train models a single coach layout (coachName, default AC) with 5 berth types (LOWER, MIDDLE, UPPER, SIDE_LOWER, SIDE_UPPER).
- **Third-Party Auth SaaS:** Email OTP, password login, refresh-token rotation with reuse detection, optional Google OAuth ID-token verification, and rg_pat_ MCP keys are implemented directly with PostgreSQL persistence.
- **Automated Payment Capture by the AI:** Neither the web assistant nor external MCP clients can mark a booking paid; payment always requires user completion via Razorpay Checkout, Payment Link, or non-prod sandbox payment.

---

## 3. Target Personas & Core User Journeys


| Persona                                | Primary Goal                                                                                                                           | Primary Surface                                               |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| **Everyday Traveler**                  | Quickly find trains, pick preferred berths, pay securely, and download/print a boarding pass                                           | Web UI (/, /search, /seats/:scheduleId, /bookings/:bookingId) |
| **Conversational / Hinglish Traveler** | Book in natural language (including for senior citizens) without clicking through multi-step forms                                     | /assistant page or global Cmd+K slide-over drawer             |
| **MCP Power User / Developer**         | Connect Claude.ai, Cursor, or MCP Inspector directly to their Rail Yatra account to search and hold seats                              | /settings (MCP API Keys) and POST /mcp                        |
| **Platform Administrator**             | Manage stations, trains, berth layouts, routes, and daily schedules (including emergency schedule cancellation with automatic refunds) | /admin (ADMIN role only)                                      |

### Core User Journeys (UJ-1 – UJ-8)

- **UJ-1 — Authentication & Session Security:** Register with email/password and 6-digit HMAC-SHA256 OTP (POST /api/users/auth/send-otp → verify-otp), sign in via password or Google OAuth (google-auth), rotate refresh tokens with reuse detection, or log out cleanly.
- **UJ-2 — Fuzzy Search & Segment Berth Selection:** Type misspelled origin/destination names into pg_trgm autocomplete, view live segment-accurate berth counts and fare ranges on /search, filter by berth type, and select up to 6 seats on the interactive coach schematic (/seats/:scheduleId).

![Rail Yatra Fuzzy Station Autocomplete](assets/autocomplete-station.png)

![Rail Yatra Interactive Coach Map](assets/preview-coach-map.png)

- **UJ-3 — Hinglish Conversational Booking (/assistant & Cmd+K Drawer):** Enter "kal delhi se kanpur subah AC lower berth chahiye". The assistant resolves IST relative dates (aaj, kal, parso), calls search_trains and get_available_seats, presents BookingPreviewCard (with automatic senior 60+ berth suggestions when applicable), waits for explicit confirmation, holds seats for 10 minutes, and streams PaymentReadyCard with countdown and checkout options.

![Rail Yatra Conversational Assistant](assets/preview-assistant.png)

- **UJ-4 — External MCP Client Booking (rg_pat_):** Generate a scoped personal access token in /settings, copy the rg_pat_… key once, configure Claude.ai/Cursor/Inspector with Authorization: Bearer RG_PAT_TOKEN, and complete the same preview_booking → create_booking workflow externally.

![Rail Yatra MCP API Keys Settings](assets/preview-settings-mcp.png)

- **UJ-5 — Dual-Path Razorpay Checkout & Live E-Ticket:** Pay via Razorpay Checkout modal (Path A: POST /api/bookings/:bookingId/verify-payment) or hosted Payment Link / webhook (Path B: POST /api/payments/webhooks/razorpay). The booking detail page renders a boarding-pass e-ticket and updates live from PAYMENT_PENDING to CONFIRMED over fetch() ReadableStream SSE.

![Rail Yatra Payment Ready Card](assets/preview-payment-card.png)

![Rail Yatra Boarding Pass E-Ticket Preview](assets/ticket-preview.png)

- **UJ-6 — Cancellation, Expiry & Late-Capture Refunds:** Cancel an unstarted booking to immediately release segment locks and queue an idempotent ISSUE_REFUND job if already captured. If a user's Razorpay payment arrives after the 10-minute DB hold expires, the booking remains EXPIRED, the payment stays CAPTURED, and exactly one automatic refund job is queued.
- **UJ-7 — Prompt-Injection Resilience:** Seeded trains 12301 and 12952 carry adversarial notice strings. [promptSanitizer.ts](../backend/src/shared/promptSanitizer.ts) neutralizes instruction-like patterns before returning data to either the UI (sanitizedFlag) or the LLM, and confirmationGate blocks unconfirmed mutations even if an attacker attempts direct injection.
- **UJ-8 — Admin Catalog & Schedule Operations:** An ADMIN user creates stations, trains with validated berth layouts (unique seatNumber), continuous routes (starting at sequenceNumber = 1), and schedules (atomically initializing ScheduleInventory, SeatInventory, and RouteStop in one transaction). Cancelling a schedule atomically cancels active bookings, releases segment locks, and enqueues refunds and emails.

---

## 4. Functional Requirements

### Auth & MCP Personal Access Tokens (FR-AUTH)

- **FR-AUTH-1:** Support email signup with 6-digit OTP stored using HMAC-SHA256 and crypto.timingSafeEqual, hourly rate cap (OTP_RATE_MAX_PER_HOUR), and max verification attempts (OTP_MAX_VERIFY_ATTEMPTS). Support Redis when configured and PostgreSQL OtpSession fallback otherwise.
- **FR-AUTH-2:** Issue short-lived JWT access tokens (ACCESS_TOKEN_EXP, default 15m) and rotating refresh tokens (REFRESH_TOKEN_EXP, default 7d) persisted in refresh_tokens with reuse detection that revokes the device's token chain.
- **FR-AUTH-3:** Support optional Google OAuth ID-token login (POST /api/users/auth/google-auth) and profile management (GET/PATCH/DELETE /api/users/user/profile).
- **FR-AUTH-4:** Allow users to create, list, and revoke long-lived MCP PATs (rg_pat_…). Store only SHA-256 hashes (mcp_tokens.tokenHash), return plaintext exactly once on creation, check revocation/expiry on every request, and update lastUsedAt asynchronously.
- **FR-AUTH-5:** Expose POST /api/eval/token only when ENABLE_EVAL_TOKEN_ROUTE is true and NODE_ENV is not production (returns 404 otherwise).

### Catalog & Fuzzy Search (FR-SRCH)

- **FR-SRCH-1:** Admin-only CRUD for stations, trains, routes, and schedules under /api/admins, guarded by requireAuth and requireRole ADMIN.
- **FR-SRCH-2:** Schedule creation atomically writes Schedule, ScheduleInventory, SeatInventory, and RouteStop inside one Prisma transaction; schedule cancellation atomically marks records cancelled, deletes SeatSegmentLock rows, cancels active bookings, and queues ISSUE_REFUND and SEND_BOOKING_EMAIL jobs.
- **FR-SRCH-3:** GET /api/search/autocomplete performs parameterized PostgreSQL pg_trgm similarity search with normalized typo/city aliases across stations (name, city, code) and prefix fallback.
- **FR-SRCH-4:** GET /api/search/trains resolves fuzzy origin/destination stations, matches ACTIVE schedules with fromSeq < toSeq, computes live segment-accurate counts directly from seat_inventories and seat_segment_locks, filters fare range by seatType when provided, and passes train notices through promptSanitizer.

### Segment-Aware Inventory (FR-INV)

- **FR-INV-1:** Expose public GET /api/inventory/schedules/:scheduleId/availability and authenticated GET /api/inventory/schedules/:scheduleId/seats with optional fromSeq, toSeq, seatType, and status filters.
- **FR-INV-2:** Model occupied berth segments as half-open intervals [fromSeq, toSeq) so a.fromSeq < b.toSeq AND b.fromSeq < a.toSeq defines overlap, permitting back-to-back journeys (1→3 and 3→5) on the same seat.
- **FR-INV-3:** holdSeats sorts seatIds to prevent deadlocks, acquires FOR UPDATE NOWAIT row locks (mapping PostgreSQL 55P03 to SEATS_LOCKED 409), inserts SeatSegmentLock rows (mapping 23P01 exclusion violations to SEATS_UNAVAILABLE 409), and recalculates schedule aggregates.
- **FR-INV-4:** confirmSeats promotes LOCKED → BOOKED strictly WHERE lockExpiresAt > NOW() so late captures cannot silently hijack expired holds.

### Booking & Confirmation Guardrail (FR-BOOK)

- **FR-BOOK-1:** Limit bookings to 1–6 seats (MAX_SEATS_PER_BOOKING = 6), matching passenger counts, unique seatIds, distinct origin/destination, and passenger ages 1–120.
- **FR-BOOK-2:** previewBooking computes exact Prisma.Decimal(10, 2) total fare, suggests available LOWER/SIDE_LOWER berths if any passenger has age >= 60, hashes the canonical payload with SHA-256, and stores a single-use 5-minute BookingConfirmation handle.
- **FR-BOOK-3:** createBooking atomically claims idempotency_records (IN_PROGRESS) and consumes confirmationId (mandatory for MCP/agent; verified by user, unused status, expiry, and SHA-256 hash). Holds seats in Tx 1 (BOOKING_TTL_SECONDS, default 600s), generates unique RG-prefixed PNR, and creates the Razorpay Order and expiring Payment Link outside the DB transaction (cleaning up locks on hard gateway failure).
- **FR-BOOK-4:** cancelBooking uses CAS updates on version, releases locks, and atomically enqueues an idempotent ISSUE_REFUND job (if CONFIRMED) plus SEND_BOOKING_EMAIL.

### Payments, Webhooks & Background Worker (FR-PAY)

- **FR-PAY-1:** Abstract gateways behind PaymentGateway with RazorpayGateway and non-prod SandboxGateway (blocked at startup if NODE_ENV is production or ALLOW_SANDBOX_PAYMENT is false).
- **FR-PAY-2:** Mount POST /api/payments/webhooks/razorpay with express.raw (application/json, 2mb limit) **before** express.json(). Validate x-razorpay-signature using timing-safe hex HMAC-SHA256, durably insert into webhook_inbox and jobs (PROCESS_WEBHOOK) before returning 200 OK, and return 500 only if durable DB ingest fails.
- **FR-PAY-3:** Handle payment.captured, payment_link.paid, payment.failed, payment_link.expired, and refund.processed idempotently.
- **FR-PAY-4:** Run worker.ts with FOR UPDATE SKIP LOCKED to execute PROCESS_WEBHOOK, SEND_OTP_EMAIL, SEND_WELCOME_EMAIL, SEND_BOOKING_EMAIL, and ISSUE_REFUND jobs (exponential backoff capped at 300s, maxAttempts = 5, non-retryable 401/403 moved immediately to DEAD), plus a 15-second hold-expiry sweep for PAYMENT_PENDING bookings.

### Stateless MCP v2 Server (FR-MCP)

- **FR-MCP-1:** Serve stateless 2026-07-28 Streamable HTTP MCP at POST /mcp using @modelcontextprotocol/server v2 with stateless mode, no Mcp-Session-Id, Host/Origin validation (ALLOWED_HOSTS, ALLOWED_ORIGINS), Bearer auth, and (userId, Mcp-Name) rate limiting (120 req/min).
- **FR-MCP-2:** Register exactly 8 thin tool adapters delegating directly to domain services: autocomplete_stations, search_trains, get_available_seats, preview_booking, create_booking, get_booking_details, list_my_bookings, and cancel_booking.
- **FR-MCP-3:** Never accept userId as a tool input argument; derive identity strictly from verified authInfo. Return both human-readable content text and Zod-validated structuredContent JSON, plus structured isError recovery hints.

### LangGraph.js Agent & Streaming (FR-AGENT)

- **FR-AGENT-1:** Orchestrate turns via a modular StateGraph (loadContext → agentReason → confirmationGate → mcpToolExecutor → postToolSync) invoking the 8 MCP tools in-process via @modelcontextprotocol/client.
- **FR-AGENT-2:** Persist checkpoints in PostgreSQL schema langgraph via PostgresSaver (degrading cleanly to MemorySaver in tests) and strictly scope GET /api/chat/:conversationId to req.user.id.
- **FR-AGENT-3:** Enforce confirmationGate in code (blocking create_booking without an active, matching, unused, unexpired confirmationId and explicit English/Hinglish affirmative reply; rejecting negations like nahi, mat, don't, and ? questions) and enforce MAX_TOOL_STEPS = 6.
- **FR-AGENT-4:** Stream typed SSE events (session, token, tool_start, tool_end, preview_ready, payment_ready, booking_updated, usage, done, error) over POST /api/chat with AbortController disconnect cancellation, streaming thinking/response tag filtering, and token/USD cost tracking.

### Frontend Workspace & E-Ticket (FR-UI)

- **FR-UI-1:** Deliver a crisp neutral light palette (#F6F7F9 canvas, #FFFFFF surface, #0B1220 primary ink, #1D4ED8 cobalt active accent) with Plus Jakarta Sans, Inter, and JetBrains Mono, using lucide-react icons only.
- **FR-UI-2:** Stream live booking status updates via fetch() ReadableStream SSE ([sse.ts](../frontend/src/api/sse.ts)) supporting Authorization Bearer headers and single-flight 401 refresh and retry.
- **FR-UI-3:** Provide print-ready e-ticket styling (@media print) on /bookings/:bookingId, hide /admin strictly behind user.role ADMIN, and render sandbox pay strictly when backend returns sandboxMode.

---

## 5. Non-Functional Requirements


| Category                  | Requirement                                              | Implementation                                                                                                                                       |
| ------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Security**              | Zero hardcoded secrets; fail-fast startup validation     | Zod v4 validation in[env.ts](../backend/src/config/env.ts); rejects identical JWT secrets or sandbox/eval flags in production                        |
| **Security**              | Timing-safe cryptography & tenant isolation              | timingSafeHexEqual for Razorpay and OTP HMAC; userId derived solely from verified JWT or SHA-256 mcp_tokens                                          |
| **Concurrency**           | Zero overlapping active seat holds under race            | FOR UPDATE NOWAIT + EXCLUDE USING GIST on int4range(fromSeq, toSeq, '[)') + CAS version                                                              |
| **Reliability**           | At-least-once durable webhooks & background jobs         | webhook_inbox + jobs committed before 200 OK; FOR UPDATE SKIP LOCKED with stale-lock reclaim (> 5 min)                                               |
| **Latency & Cost**        | Bounded AI loop & transparent usage                      | MAX_TOOL_STEPS = 6, per-turn token and USD estimate logging ([pricing.ts](../backend/src/modules/agent/llm/pricing.ts)), tools/list cache hint (60s) |
| **Cloud Portability**     | Neon transaction-pooler safe                             | Row-level FOR UPDATE SKIP LOCKED in worker; separate DATABASE_URL (pooled) and DIRECT_DATABASE_URL (migrations/checkpoints)                          |
| **Observability**         | Structured tracing across HTTP, MCP, Agent & Worker      | Pino JSON logger with x-correlation-id echoed on responses and forwarded into MCP calls and jobs.correlationId                                       |
| **Accessibility & Print** | Clean keyboard focus, reduced motion, printable e-ticket | Cobalt focus-visible ring, prefers-reduced-motion support, print-ticket layout rules                                                                 |
| **Maintainability**       | Strict typing & layered modular boundaries               | strict and noUncheckedIndexedAccess TypeScript flags, ESLint, Prettier, routes → controller → service → repository                                |

---

## 6. Delivery Scope / System Modules


| Module        | Location                           | Responsibility                                                                                                       |
| ------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| auth          | backend/src/modules/auth/          | OTP/password/Google auth, refresh rotation, profile CRUD, MCP PAT management, dev-only eval token route              |
| catalog       | backend/src/modules/catalog/       | Admin-only stations, trains, routes, schedules (atomic init and cancellation)                                        |
| search        | backend/src/modules/search/        | pg_trgm fuzzy autocomplete, station aliases, live segment-accurate train search, sanitized notices                   |
| inventory     | backend/src/modules/inventory/     | Availability summary, segment berth map, transactional holdSeats / confirmSeats / releaseSeats                       |
| booking       | backend/src/modules/booking/       | previewBooking handle minting, idempotent createBooking, CAS cancel, bookingEvents SSE hub                           |
| payment       | backend/src/modules/payment/       | Razorpay and Sandbox gateways, raw-body webhook ingest, refund processing, idempotency_records                       |
| notifications | backend/src/modules/notifications/ | Rail Yatra transactional HTML emails via SendGrid or console provider                                                |
| agent         | backend/src/modules/agent/         | Modular LangGraph.js and AWS Bedrock agent, confirmation/loop guardrails, Postgres checkpointer, SSE streaming       |
| mcp           | backend/src/mcp/                   | Stateless 2026-07-28 MCP v2 router and 8 thin tool adapters                                                          |
| worker        | backend/src/worker.ts              | SKIP LOCKED job runner and 15s booking hold-expiry sweep                                                             |
| frontend      | frontend/                          | React 19 + TS + Vite + Tailwind CSS v4 SPA (11 routes, CoachMap, boarding-pass view, assistant drawer, MCP settings) |

---

## 7. Risks, Edge Cases & Code-Level Mitigations


| Risk / Edge Case                       | Failure Mode                                                                       | Code-Level Mitigation                                                                                                                                                                         |
| -------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Overlapping segment race**           | Two users lock 1→3 and 2→4 on the same seat simultaneously                       | Sorted seatIds + FOR UPDATE NOWAIT (55P03 → SEATS_LOCKED 409) backed by PostgreSQL GiST exclusion constraint (23P01 → SEATS_UNAVAILABLE 409)                                                |
| **Neon transaction-mode pooler**       | Session-level locks can leak or fail across pooled connections                     | Row-level FOR UPDATE SKIP LOCKED in worker.ts and DIRECT_DATABASE_URL for migrations and checkpoints                                                                                          |
| **Prompt injection in train notices**  | Malicious train.notice tries to trigger create_booking or leak PNRs                | promptSanitizer.ts flags/neutralizes instruction patterns (sanitizedFlag), MCP instructions mark notices untrusted, and confirmationGate enforces explicit user confirmation in code          |
| **Duplicate webhook or request retry** | Razorpay delivers payment.captured multiple times or user double-clicks Book       | Atomic idempotency_records (IN_PROGRESS → COMPLETED), unique externalEventId in webhook_inbox, and CAS status/version transitions                                                            |
| **Late payment after hold expiry**     | Razorpay Payment Link requires expire_by >= now + 15m while DB hold expires at 10m | confirmSeats requires lockExpiresAt > NOW(). Late capture keeps booking EXPIRED, marks PaymentOrder CAPTURED, and queues exactly 1 ISSUE_REFUND job                                           |
| **LLM tool hallucination or loop**     | Model invents seat IDs, loops endlessly, or calls create_booking unconfirmed       | Zod v4 validation on all 8 MCP tools, MAX_TOOL_STEPS = 6 hard loop cap, confirmationGate code check, deterministic segment hydration, and Bedrock toolConfig compatibility on synthesis turns |
| **Cross-tenant data access**           | Caller passes another user's userId, bookingId, or conversationId                  | userId is omitted from all MCP tool schemas and request bodies; all queries filter by verified req.user.id / ownerUserId                                                                      |

---

## 8. Acceptance Criteria

- [X]  backend/ builds (tsc -p tsconfig.json), passes ESLint, and enforces strict TypeScript (strict, noUncheckedIndexedAccess).
- [X]  frontend/ builds (tsc and vite build) and passes ESLint with Tailwind CSS v4 tokens, Plus Jakarta Sans / Inter / JetBrains Mono, and consistent Rail Yatra branding with monochrome lucide-react iconography.
- [X]  Unified Prisma 7 schema ([schema.prisma](../backend/prisma/schema.prisma)) uses Decimal(10, 2) for all money columns, cross-domain foreign keys, and custom migration 0002_pg_extensions_and_constraints (pg_trgm, btree_gist, exclusion constraint, range check, jobs index).
- [X]  Idempotent [seed.ts](../backend/src/db/seed.ts) seeds 17 Indian railway stations, 8 trains (including prompt-injection notice test cases on 12301 and 12952), 14 days of schedules, and demo/admin accounts.
- [X]  Stateless MCP v2 endpoint (/mcp) exposes all 8 thin tool adapters, rejects unauthenticated calls with 401, validates Host/Origin, and enforces per-(userId, Mcp-Name) rate limits.
- [X]  Modular agent module implements StateGraph, PostgresSaver, confirmationGate, MAX_TOOL_STEPS = 6, in-process /mcp client calls, streaming thinking/response tag filtering, and typed SSE streaming (POST /api/chat and GET /api/bookings/:bookingId/events).
- [X]  16 unit test files (65 tests) and 1 MCP integration test (4 tests) pass under Vitest; 42-case Bedrock eval suite achieved 41/42 (97.62%) with 0 safety violations in v4_final (see [EVALUATION.md](EVALUATION.md)).
- [ ]  Concurrency test suite ([bookingConcurrency.test.ts](../backend/tests/concurrency/bookingConcurrency.test.ts)) defines 4 race/chaos scenarios — Pending execution against an isolated TEST_DATABASE_URL.
