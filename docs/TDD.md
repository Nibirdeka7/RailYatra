# Rail Yatra : Technical Design Document (TDD)

**Document Version:** 1.0
**Status:** Implemented (v0.1.0)
**Product Name:** Rail Yatra
**Repository Path:** `rail-genie/`
**Companion Docs:** [PRD.md](PRD.md) · [API_AND_WORKFLOWS.md](API_AND_WORKFLOWS.md)

---

## 1. Purpose & Scope

This Technical Design Document specifies the architecture, data model, concurrency invariants, AI orchestration graph, MCP v2 integration, configuration surface, error taxonomy, and verification strategy for **Rail Yatra**. Every package version, table, column, constraint, route, tool name, and file path reflects the exact implementation on disk inside `rail-genie/`.

---

## 2. Technology Stack

### Backend (`rail-genie/backend/package.json`)


| Layer                   | Package / Technology                                            | Version                                  | Rationale                                                                       |
| ----------------------- | --------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------- |
| Runtime                 | Node.js (ESM`"type": "module"`)                                 | `>=22.0.0`                               | Native TypeScript ecosystem, Web`Request`/`Response`, `fetch()`                 |
| Language                | TypeScript                                                      | `^5.8.3`                                 | Strict typing (`strict`, `noUncheckedIndexedAccess`), shared contracts          |
| HTTP Framework          | Express                                                         | `^5.1.0`                                 | Mature middleware ecosystem with async error support                            |
| Security & Headers      | `helmet`, `cors`, `cookie-parser`                               | `^8.1.0`, `^2.8.5`, `^1.4.7`             | Hardened headers, explicit MCP CORS headers, httpOnly cookies                   |
| Validation              | `zod` (`zod/v4`)                                                | `^4.0.0`                                 | Startup env validation, HTTP request validation, MCP tool schemas               |
| ORM & DB Driver         | `prisma`, `@prisma/client`, `@prisma/adapter-pg`, `pg`          | `^7.10.1`, `^8.23.1`                     | Prisma 7 driver adapter (`prisma-client` generator) + raw SQL access            |
| Database                | PostgreSQL (Neon) +`pg_trgm` + `btree_gist`                     | Postgres 15+                             | ACID transactions, fuzzy trigram search, GiST interval exclusions,`SKIP LOCKED` |
| Optional Cache / PubSub | `ioredis`                                                       | `^6.2.0`                                 | Optional Redis rate limiting, OTP storage, and cross-instance SSE Pub/Sub       |
| Logging                 | `pino`                                                          | `^9.7.0`                                 | Low-overhead structured JSON logs with`x-correlation-id`                        |
| Auth & Crypto           | `bcryptjs`, `jsonwebtoken`, `google-auth-library`               | `^3.0.3`, `^9.0.3`, `^11.4.1`            | Password hashing, JWT rotation, Google OAuth verification                       |
| Email                   | `@sendgrid/mail`                                                | `^8.1.6`                                 | Transactional Rail Yatra emails (with`console` provider for dev)                |
| Payments                | `razorpay`                                                      | `^2.9.9`                                 | Orders, hosted expiring Payment Links, refunds, HMAC webhooks                   |
| MCP Server & Client     | `@modelcontextprotocol/{server,client,express,node}`            | `^2.6.0`, `^2.6.0`, `^2.0.3`, `^2.1.3`   | Official SDK v2 stateless`2026-07-28` MCP implementation                        |
| AI Agent                | `@langchain/{langgraph,core,aws,langgraph-checkpoint-postgres}` | `^1.8.2`, `^1.5.7`, `^1.5.6`, `^1.3.0`   | Stateful graph orchestration, AWS Bedrock Converse, Postgres checkpoints        |
| Testing & Tooling       | `vitest`, `tsx`, `eslint`, `prettier`                           | `^5.1.2`, `^4.19.4`, `^9.28.0`, `^3.5.3` | Fast unit/integration/concurrency tests and TS execution                        |

### Frontend (`rail-genie/frontend/package.json`)


| Layer                | Package / Technology                                | Version                                 | Rationale                                                               |
| -------------------- | --------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------------- |
| UI Library           | `react`, `react-dom`                                | `^19.1.0`                               | Concurrent UI, clean hooks composition                                  |
| Routing              | `react-router-dom`                                  | `^7.6.2`                                | SPA routes with`ProtectedRoute` and `AdminRoute` guards                 |
| Build & Styling      | `vite`, `tailwindcss`, `@tailwindcss/vite`          | `^6.3.5`, `^4.3.5`, `^4.3.5`            | Instant HMR, Tailwind v4 CSS`@theme` design tokens                      |
| State & Server Cache | `zustand`, `@tanstack/react-query`                  | `^5.0.5`, `^5.80.6`                     | Lightweight client stores + server cache/invalidation                   |
| Forms & Validation   | `react-hook-form`, `@hookform/resolvers`, `zod`     | `^7.94.0`, `^7.1.0`, `^4.6.7`           | Type-safe forms aligned with backend Zod v4 rules                       |
| HTTP & Markdown      | `axios`, `react-markdown`, `remark-gfm`, `date-fns` | `^1.9.0`, `^10.1.0`, `^4.0.1`, `^4.1.0` | Single-flight refresh interceptor, GFM chat rendering, IST date helpers |
| Icons                | `lucide-react`                                      | `^0.511.0`                              | Consistent`strokeWidth={1.75}` monochrome iconography                   |

---

## 3. Design Rationale Callouts

> **Why a Modular Monolith (`server.ts` + `worker.ts`) over Microservices?**
> Splitting auth, catalog, inventory, booking, and payment across separate databases forced legacy prototypes into distributed sagas (`SagaLog`), Kafka topics, and cross-service HTTP hops. A modular monolith keeps strict domain folders (`routes -> controller -> service -> repository`) while letting booking holds, `SeatSegmentLock` inserts, `jobs` enqueueing, and `BookingConfirmation` consumption commit atomically in a single PostgreSQL ACID transaction.

> **Why Postgres `SKIP LOCKED` `jobs` Queue over Kafka?**
> At railway booking scale (tens of thousands of jobs/day, not millions/sec), operating Kafka brokers, ZooKeeper/KRaft, and consumer lag dashboards adds operational overhead with zero product benefit. A `jobs` table with `FOR UPDATE SKIP LOCKED` and a composite `("status", "runAt")` index guarantees transactional outbox semantics (a booking confirmation email or refund job is committed **in the exact same transaction** as the booking mutation) with automatic stale-lock recovery and exponential backoff.

> **Why Postgres `pg_trgm` over Elasticsearch?**
> Station catalogs contain tens to thousands of rows, not petabytes of logs. Legacy Elasticsearch required asynchronous Kafka sync and caused stale availability in search results. Parameterized `pg_trgm` GIN indexes on `stations(name, city, code)` handle typos (`dehli`, `guwhati`, `howra`) in single-digit milliseconds while joining live `seat_inventories` and `seat_segment_locks` with zero sync lag.

> **Why `EXCLUDE USING GIST` + `FOR UPDATE NOWAIT` over Redis Lua Seat Locks?**
> Redis locks live outside the relational database: network partitions or TTL drift can cause split-brain double bookings, and Redis is optional in Rail Yatra. Enforcing half-open intervals `int4range("fromSeq", "toSeq", '[)')` inside PostgreSQL's GiST index makes overlapping `LOCKED`/`BOOKED` rows mathematically impossible even under bugs or concurrent horizontal replicas.

> **Why Stateless MCP v2 (`2026-07-28`) + Explicit `confirmationId` Handles?**
> Stateless Streamable HTTP (`legacy: 'stateless'`, no `Mcp-Session-Id`) scales cleanly behind any serverless/PaaS load balancer without sticky sessions. Requiring a single-use, 5-minute, SHA-256-bound `confirmationId` from `preview_booking` ensures external MCP clients (Claude.ai, Cursor) and the built-in agent cannot jump straight to holding seats with tampered fares, stations, or passengers.

> **Why Single-Language TypeScript (LangGraph.js + AWS Bedrock) over Polyglot?**
> Keeping the HTTP API, MCP v2 server, background worker, LangGraph.js agent, and React frontend in strict TypeScript shares Zod schemas, domain DTOs, and Prisma types without maintaining a separate Python agent microservice or duplicating authentication middleware.

> **Why Code-Level Guardrails over Prompt-Only Safety?**
> System prompts are probabilistic hints; adversarial input or indirect prompt injection (such as malicious `train.notice` strings) can sway model behavior. Rail Yatra enforces critical invariants in deterministic code: `userId` is stripped from all tool schemas, `promptSanitizer` scrubs catalog text, `confirmationGate` inspects state + explicit English/Hinglish affirmative regexes, and `createBooking` re-verifies the SHA-256 hash inside the database transaction.

---

## 4. High-Level Architecture

![Rail Yatra System Architecture Overview](assets/architecture-overview.svg)

```mermaid
flowchart LR
  subgraph Surfaces["Client Surfaces"]
    Web["React + TS Web App (Search, CoachMap, E-Ticket, Assistant)"]
    MCPExt["External MCP Clients (Claude, Cursor, Inspector)"]
    RzpWH["Razorpay Webhooks"]
  end

  subgraph Monolith["Rail Yatra Backend (2 Entrypoints)"]
    Server["server.ts (Express 5: /api/*, /mcp, /api/chat, raw webhooks)"]
    Agent["modules/agent (LangGraph.js + Bedrock)"]
    MCP["POST /mcp (Stateless v2, 8 thin tools)"]
    Worker["worker.ts (SKIP LOCKED jobs + 15s hold expiry sweep)"]
  end

  subgraph DataPlane["Managed Cloud Plane"]
    PG[("Neon PostgreSQL (Prisma 7, pg_trgm, btree_gist, jobs, langgraph)")]
    Redis[("Upstash Redis (Optional: rate limits, Pub/Sub)")]
    Bedrock["AWS Bedrock Converse"]
    Razorpay["Razorpay API"]
    SendGrid["SendGrid Email"]
  end

  Web -->|REST + SSE| Server
  MCPExt -->|Bearer rg_pat_ / JWT| MCP
  RzpWH -->|POST raw JSON + HMAC| Server
  Server --> Agent
  Agent -->|in-process @modelcontextprotocol/client| MCP
  Agent --> Bedrock
  MCP --> PG
  Server --> PG
  Server --> Redis
  Server --> Razorpay
  Worker --> PG
  Worker --> Redis
  Worker --> Razorpay
  Worker --> SendGrid
```

### Core Architectural Principles

1. **Strict Module Layering:** `*.routes.ts -> *.controller.ts -> *.service.ts -> *.repository.ts`. Only a module's own repository/service queries its tables; cross-module writes pass the caller's `Prisma.TransactionClient` (`tx`).
2. **Unified Tool Surface:** Both external MCP clients and the built-in LangGraph.js agent invoke the exact same 8 MCP tool handlers via `@modelcontextprotocol/client` (`inProcessFetch` in `modules/agent/mcp/mcpClient.ts` forwards `Authorization`, `x-correlation-id`, `Mcp-Method`, and `Mcp-Name`).
3. **Zero Trust on Caller Identity:** Neither HTTP request bodies nor MCP tool inputs accept `userId`. Identity is always derived from verified JWT or SHA-256 `mcp_tokens` records.
4. **Raw-Body Webhook Precedence:** `paymentWebhookRouter` (`express.raw`) is mounted in `server.ts` **before** `express.json()` so HMAC-SHA256 runs against exact wire bytes.
5. **Neon Pooler Compatibility:** Zero session-level advisory locks; background concurrency uses `FOR UPDATE SKIP LOCKED`.

---

## 5. Exact Repository Structure

```text
rail-genie/
├── package.json                       # concurrently dev, build, lint, test scripts
├── ARCHITECTURE.md
├── docs/
│   ├── PRD.md
│   ├── TDD.md
│   ├── API_AND_WORKFLOWS.md
│   └── assets/                        # 5 SVGs, 8 PNG screenshots, demo.gif
├── backend/
│   ├── .env.example
│   ├── package.json
│   ├── prisma.config.ts               # Reads DIRECT_DATABASE_URL, registers seed
│   ├── prisma/
│   │   ├── schema.prisma              # Unified schema (Prisma 7 prisma-client)
│   │   └── migrations/
│   │       ├── 0001_init/
│   │       ├── 0002_pg_extensions_and_constraints/
│   │       └── 20261229142737_initialized/
│   ├── src/
│   │   ├── server.ts                  # Entrypoint 1: Express 5 HTTP + /mcp + SSE + webhooks
│   │   ├── worker.ts                  # Entrypoint 2: SKIP LOCKED jobs + 15s hold expiry sweep
│   │   ├── config/                    # db.ts, env.ts, index.ts, logger.ts, redis.ts
│   │   ├── db/                        # prisma.ts, seed.ts (17 stations, 8 trains, 14d schedules)
│   │   ├── shared/                    # errors.ts, asyncHandler.ts, correlationId.ts,
│   │   │                              # promptSanitizer.ts, sanitizer.ts, utils.ts, middleware/
│   │   ├── mcp/
│   │   │   ├── mcp.context.ts, mcp.errors.ts, mcp.routes.ts, mcp.server.ts
│   │   │   └── tools/                 # 8 thin tool adapters (one file per tool)
│   │   ├── types/express.d.ts
│   │   └── modules/
│   │       ├── auth/                  # routes, controller, service, repository, schemas, utils
│   │       ├── catalog/               # routes, controller, service, repository, schemas
│   │       ├── search/                # routes, controller, service, repository, schemas
│   │       ├── inventory/             # routes, controller, service, repository, schemas
│   │       ├── booking/               # routes, controller, service, repository, schemas, utils, bookingEvents.ts
│   │       ├── payment/               # routes, controller, service, repository, schemas, gateways/
│   │       ├── notifications/         # email.service.ts, email.templates.ts
│   │       └── agent/                 # Modular LangGraph.js + AWS Bedrock subsystem:
│   │           ├── index.ts, agent.routes.ts, agent.controller.ts, agent.service.ts, agent.schemas.ts
│   │           ├── graph.ts           # Declarative 68-line StateGraph wiring only
│   │           ├── state/             # agent.state.ts, helpers.ts
│   │           ├── prompts/           # system.prompt.ts, bookingRules.prompt.ts, prompt.builder.ts
│   │           ├── nodes/             # loadContext, agentReason, confirmationGate, mcpToolExecutor, postToolSync
│   │           ├── edges/             # agent.edges.ts
│   │           ├── guardrails/        # confirmation.guard.ts, loop.guard.ts
│   │           ├── mcp/               # mcpClient.ts (in-process), toolAdapter.ts
│   │           ├── llm/               # bedrock.factory.ts, pricing.ts
│   │           ├── persistence/       # checkpointer.ts (PostgresSaver / MemorySaver), threadAccess.ts
│   │           └── streaming/         # sse.ts, eventMapper.ts
│   └── tests/
│       ├── unit/                      # 8 domain tests + 5 agent tests under unit/agent/
│       ├── integration/mcp.test.ts
│       ├── concurrency/bookingConcurrency.test.ts
│       └── evals/runEvals.ts          # 33-case Bedrock eval harness
└── frontend/
    ├── .env.example
    ├── index.html, package.json, vite.config.ts
    ├── public/favicon.svg
    └── src/
        ├── App.tsx, main.tsx, index.css (Tailwind v4 @theme tokens)
        ├── api/                       # client.ts, sse.ts, auth/search/inventory/booking/admin/chat.api.ts
        ├── store/                     # auth, booking, search, assistant, toast, ui stores (Zustand)
        ├── hooks/                     # useDebounce.ts, useBookingEvents.ts
        ├── router/                    # index.tsx, ProtectedRoute.tsx, AdminRoute.tsx
        ├── types/api.ts
        ├── utils/                     # cn.ts, constants.ts, format.ts, razorpay.ts
        ├── components/                # brand/, layout/, search/, seats/, assistant/, ui/
        └── pages/                     # 11 pages (Home, Login, Search, SeatSelection, Booking,
                                       # MyBookings, BookingDetail, Settings, Assistant, Admin, NotFound)
```

---

## 6. Complete Data Model (`backend/prisma/schema.prisma`)

All money columns use `Decimal @db.Decimal(10, 2)` (never IEEE-754 floats). Prisma 7 outputs the client to `backend/src/generated/prisma/client.js`.

### Enums


| Enum                 | Values                                                                                       |
| -------------------- | -------------------------------------------------------------------------------------------- |
| `UserRole`           | `USER`, `ADMIN`                                                                              |
| `SeatType`           | `LOWER`, `MIDDLE`, `UPPER`, `SIDE_LOWER`, `SIDE_UPPER`                                       |
| `ScheduleStatus`     | `ACTIVE`, `CANCELLED`                                                                        |
| `SeatStatus`         | `AVAILABLE`, `LOCKED`, `BOOKED`, `CANCELLED`                                                 |
| `BookingStatus`      | `PAYMENT_PENDING`, `CONFIRMING`, `CONFIRMED`, `CANCELLING`, `FAILED`, `CANCELLED`, `EXPIRED` |
| `PaymentOrderStatus` | `CREATED`, `CAPTURED`, `FAILED`, `REFUND_INITIATED`, `REFUNDED`, `PARTIALLY_REFUNDED`        |
| `RefundStatus`       | `INITIATED`, `PROCESSING`, `COMPLETED`, `FAILED`                                             |
| `IdempotencyStatus`  | `IN_PROGRESS`, `COMPLETED`, `FAILED`                                                         |
| `WebhookStatus`      | `PENDING`, `PROCESSED`, `FAILED`                                                             |
| `JobStatus`          | `PENDING`, `PROCESSING`, `COMPLETED`, `DEAD`                                                 |

### Tables & Relations


| Table (`@@map`)         | Key Columns & Constraints                                                                                                                                                                                                                                                | Cascade / Relations                                                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`                 | `id`, `firstName`, `lastName`, `email` (`@unique`), `password?`, `emailVerified`, `role` (`USER`)                                                                                                                                                                        | Parent of auth tokens, bookings, confirmations, payment orders                                                                                     |
| `auth_providers`        | `provider`, `providerId`, `userId`; `@@unique([provider, providerId])`, `@@unique([userId, provider])`                                                                                                                                                                   | `User` (`Cascade`)                                                                                                                                 |
| `mcp_tokens`            | `userId`, `name`, `tokenHash` (`@unique`, SHA-256), `expiresAt?`, `lastUsedAt?`, `revokedAt?`                                                                                                                                                                            | `User` (`Cascade`)                                                                                                                                 |
| `refresh_tokens`        | `userId`, `deviceId`, `tokenJti` (`@unique`), `expiresAt`, `revokedAt?`                                                                                                                                                                                                  | `User` (`Cascade`); indexed on `userId`, `deviceId`, `expiresAt`                                                                                   |
| `otp_sessions`          | `email`, `hashedOtp`, `metadata Json`, `attempts`, `expiresAt`                                                                                                                                                                                                           | Indexed on`email`, `expiresAt` (Postgres fallback when Redis off)                                                                                  |
| `stations`              | `name` (`@unique`), `code` (`@unique`), `city`, `state?`, `description?`                                                                                                                                                                                                 | GIN trigram indexes on`name`, `city`, `code`                                                                                                       |
| `trains`                | `trainNumber` (`@unique`), `trainName`, `coachName` (`"AC"`), `totalSeats`, `notice?`                                                                                                                                                                                    | Parent of`seats`, `route`, `schedules`                                                                                                             |
| `seats`                 | `trainId`, `seatNumber`, `seatType`, `price Decimal(10,2)`; `@@unique([trainId, seatNumber])`                                                                                                                                                                            | `Train` (`Cascade`)                                                                                                                                |
| `routes`                | `trainId` (`@unique`)                                                                                                                                                                                                                                                    | `Train` (`Cascade`)                                                                                                                                |
| `route_stations`        | `routeId`, `stationId`, `sequenceNumber`, `arrivalTime?`, `departureTime?`, `distanceFromOrigin`                                                                                                                                                                         | `Route`/`Station` (`Cascade`); unique `(routeId, sequenceNumber)` & `(routeId, stationId)`                                                         |
| `schedules`             | `trainId`, `departureDate @db.Date`, `status`; `@@unique([trainId, departureDate])`                                                                                                                                                                                      | `Train` (`Cascade`)                                                                                                                                |
| `schedule_inventories`  | `scheduleId` (`@unique`), `totalSeats`, `available`, `locked`, `booked`, `status`, `version`                                                                                                                                                                             | `Schedule` (`Cascade`), `Train` (`Restrict`)                                                                                                       |
| `seat_inventories`      | `scheduleId`, `seatId`, `seatNumber`, `seatType`, `price Decimal(10,2)`, `status`, `lockExpiresAt?`, `bookingId?`, `version`                                                                                                                                             | `Schedule`/`ScheduleInventory` (`Cascade`), `Seat` (`Restrict`), `Booking` (`SetNull`); unique `(scheduleId, seatId)` & `(scheduleId, seatNumber)` |
| `route_stops`           | `scheduleId`, `stationId`, `stationName`, `stationCode`, `sequenceNumber`                                                                                                                                                                                                | `Schedule` (`Cascade`), `Station` (`Restrict`)                                                                                                     |
| `seat_segment_locks`    | `scheduleId`, `seatId`, `fromSeq`, `toSeq`, `status`, `lockedBy?`, `lockExpiresAt?`, `bookingId?`, `version`                                                                                                                                                             | `Schedule` (`Cascade`), `Seat` (`Restrict`), `Booking` (`SetNull`); GiST exclusion constraint below                                                |
| `bookings`              | `pnr` (`@unique`), `userId`, `scheduleId`, `trainId`, `status`, `totalAmount Decimal(10,2)`, `fromSeq?`, `toSeq?`, `idempotencyKey` (`@unique`), `paymentOrderId?` (`@unique`), `lockExpiresAt?`, `version`                                                              | `User`/`Schedule`/`Train` (`Restrict`), stations (`SetNull`)                                                                                       |
| `booking_seats`         | `bookingId`, `seatId`, `seatNumber`, `seatType`, `price Decimal(10,2)`                                                                                                                                                                                                   | `Booking` (`Cascade`), `Seat` (`Restrict`); unique `(bookingId, seatId)`                                                                           |
| `passengers`            | `bookingId`, `name`, `age`, `gender`, `seatId?`                                                                                                                                                                                                                          | `Booking` (`Cascade`), `Seat` (`SetNull`)                                                                                                          |
| `booking_confirmations` | `userId`, `payloadHash`, `previewJson Json`, `expiresAt`, `usedAt?`                                                                                                                                                                                                      | `User` (`Cascade`); single-use 5-minute handle                                                                                                     |
| `payment_orders`        | `bookingId`, `userId`, `amount Decimal(10,2)`, `currency` (`"INR"`), `status`, `idempotencyKey` (`@unique`), `gatewayProvider`, `gatewayOrderId?` (`@unique`), `gatewayPaymentId?` (`@unique`), `gatewayPaymentLinkId?` (`@unique`), `gatewayPaymentLinkUrl?`, `version` | `Booking`/`User` (`Restrict`)                                                                                                                      |
| `refunds`               | `paymentOrderId`, `amount Decimal(10,2)`, `reason?`, `status`, `idempotencyKey` (`@unique`), `gatewayRefundId?` (`@unique`)                                                                                                                                              | `PaymentOrder` (`Restrict`)                                                                                                                        |
| `payment_audit_logs`    | `paymentOrderId`, `action`, `gatewayResponse Json?`, `metadata Json?`                                                                                                                                                                                                    | `PaymentOrder` (`Restrict`)                                                                                                                        |
| `idempotency_records`   | `eventKey` (`@unique`), `status` (`IdempotencyStatus`), `response Json?`, `lockedAt?`, `processedAt`                                                                                                                                                                     | Atomic`IN_PROGRESS` claim prevents duplicate races                                                                                                 |
| `webhook_inbox`         | `provider`, `externalEventId?` (`@unique`), `eventType`, `rawPayload Json`, `headers Json?`, `status`, `error?`, `receivedAt`, `processedAt?`                                                                                                                            | Durable inbox written before`200 OK`                                                                                                               |
| `jobs`                  | `type`, `payload Json`, `status`, `attempts`, `maxAttempts` (`5`), `runAt`, `lockedAt?`, `lockedBy?`, `lastError?`, `correlationId?`                                                                                                                                     | Composite`("status", "runAt")` index for `SKIP LOCKED`                                                                                             |

*Plus dedicated PostgreSQL schema `langgraph` created idempotently by `PostgresSaver.setup()` for LangGraph conversation checkpoints.*

### Custom Raw SQL Migration (`0002_pg_extensions_and_constraints/migration.sql`)

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE INDEX IF NOT EXISTS "stations_name_trgm_idx"
  ON "stations" USING GIN ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "stations_city_trgm_idx"
  ON "stations" USING GIN ("city" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "stations_code_trgm_idx"
  ON "stations" USING GIN ("code" gin_trgm_ops);

ALTER TABLE "seat_segment_locks"
  ADD CONSTRAINT "no_overlapping_active_segment_locks"
  EXCLUDE USING GIST (
    "scheduleId" WITH =,
    "seatId" WITH =,
    int4range("fromSeq", "toSeq", '[)') WITH &&
  )
  WHERE ("status" IN ('LOCKED'::"SeatStatus", 'BOOKED'::"SeatStatus"));

ALTER TABLE "seat_segment_locks"
  ADD CONSTRAINT "seat_segment_locks_valid_range"
  CHECK ("fromSeq" < "toSeq");

CREATE INDEX IF NOT EXISTS "jobs_status_runAt_idx"
  ON "jobs" ("status", "runAt");
```

---

## 7. HTTP API, MCP Tool Surface & Worker Job Matrix

### Top-Level HTTP Mounts (`backend/src/server.ts`)


| Mount             | Auth                                                          | Purpose                                                                     |
| ----------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `GET /health`     | Public                                                        | Database connectivity check (`200` / `503`)                                 |
| `/api/users`      | Mixed (public auth /`requireAuth` profile & tokens)           | OTP/password/Google auth, profile CRUD, MCP PAT management                  |
| `/api/admins`     | `requireAuth` + `requireRole('ADMIN')`                        | Station, train, route, and schedule management                              |
| `/api/search`     | Public (IP rate-limited)                                      | Fuzzy`pg_trgm` station autocomplete & live train search                     |
| `/api/inventory`  | Public availability /`requireAuth` seats                      | Schedule seat summaries and segment-accurate berth maps                     |
| `/api/bookings`   | `requireAuth`                                                 | Preview, create, list, get, cancel, verify-payment, sandbox-pay, SSE events |
| `/api/payments`   | Raw-body webhook (HMAC) /`requireAuth` order read             | Razorpay webhook durable ingest & payment order lookup                      |
| `/api/eval/token` | Non-prod opt-in (`404` by default)                            | Creates synthetic eval user + MCP PAT                                       |
| `/mcp`            | Host/Origin check +`requireAuth` + `(userId, Mcp-Name)` limit | Stateless`2026-07-28` MCP v2 Streamable HTTP server (8 tools)               |
| `/api/chat`       | `requireAuth`                                                 | LangGraph.js conversational agent SSE & user-scoped history                 |

### Worker Job Matrix (backend/src/worker.ts)

Polling intervals: **jobs every `2000ms`** (`JOB_BATCH_SIZE = 5`), **hold expiry sweep every `15000ms`** (`EXPIRY_BATCH_SIZE = 25`), stale `PROCESSING` reclaim after **5 minutes**, exponential backoff `min(2^attempts * 5, 300)` seconds, `maxAttempts = 5`. HTTP `401`/`403` errors are classified non-retryable and moved directly to `DEAD`.


| Job`type`            | Trigger                                                               | Handler                                                       |
| -------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------- |
| `PROCESS_WEBHOOK`    | Razorpay webhook durably stored in`webhook_inbox`                     | `paymentService.processWebhookInboxJob()`                     |
| `SEND_OTP_EMAIL`     | `POST /api/users/auth/send-otp`                                       | `emailService.sendOtpEmail()`                                 |
| `SEND_WELCOME_EMAIL` | `POST /api/users/auth/verify-otp`                                     | `emailService.sendWelcomeEmail()`                             |
| `SEND_BOOKING_EMAIL` | Confirm, cancel, schedule cancel, or hold expiry                      | `emailService.sendBooking{Confirmed,Cancelled,Failed}Email()` |
| `ISSUE_REFUND`       | User cancel, admin schedule cancel, or late-capture after hold expiry | `paymentService.processIssueRefundJob()`                      |

---

## 8. State Machines, Agent Pipeline & Concurrency Flows

### Booking, PaymentOrder & Job State Machines

```mermaid
stateDiagram-v2
  [*] --> PAYMENT_PENDING: createBooking (holdSeats + 10m TTL)
  PAYMENT_PENDING --> CONFIRMED: Path A verify-payment OR Path B captured (lockExpiresAt > NOW)
  PAYMENT_PENDING --> FAILED: Gateway error or payment.failed
  PAYMENT_PENDING --> CANCELLED: User or admin schedule cancel
  PAYMENT_PENDING --> EXPIRED: worker 15s sweep (lockExpiresAt <= NOW)
  CONFIRMED --> CANCELLED: User or admin cancel (queues ISSUE_REFUND)
  CONFIRMING --> CONFIRMED: Atomic confirm completes
  CANCELLING --> CANCELLED: Atomic cancel completes
```

```mermaid
stateDiagram-v2
  [*] --> CREATED: createOrderAndLink
  CREATED --> CAPTURED: verify-payment or payment.captured / payment_link.paid
  CREATED --> FAILED: payment.failed or payment_link.expired
  CAPTURED --> REFUND_INITIATED: ISSUE_REFUND job started
  REFUND_INITIATED --> REFUNDED: refund.processed (full amount)
  REFUND_INITIATED --> PARTIALLY_REFUNDED: refund.processed (partial)
```

```mermaid
stateDiagram-v2
  [*] --> PENDING: Enqueued inside caller ACID tx
  PENDING --> PROCESSING: worker claimDueJobs (SKIP LOCKED)
  PROCESSING --> COMPLETED: dispatchJob succeeds
  PROCESSING --> PENDING: Retryable error (attempts < 5, backoff)
  PROCESSING --> DEAD: attempts >= 5 OR non-retryable 401/403
```

### LangGraph.js Agent & Guardrail Pipeline

![Rail Yatra Agent Orchestration Flow](assets/agent-orchestration-flow.svg)

`backend/src/modules/agent/graph.ts` is strictly declarative (68 lines). Pure modules (`state/`, `prompts/`, `guardrails/`, `llm/pricing.ts`) have zero imports from `nodes/`, `graph.ts`, or Express controllers. Every turn passes IST date context (`Asia/Kolkata`) via `prompt.builder.ts`, runs `confirmationGate` before `mcpToolExecutor`, enforces `MAX_TOOL_STEPS = 6`, and emits typed SSE events into the React UI.

### Segment Locking & Concurrency Correctness

![Rail Yatra Segment Booking and Concurrency](assets/segment-booking-and-concurrency.svg)

Live concurrency behavior verified across two simultaneous user sessions targeting the same seats:


| User 1 Confirmed Seat 7 & 8                                     | User 2 Attempting Overlapping Hold                                                                    |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| ![User 1 booked seats 7 and 8](assets/user1bookedseat7and8.png) | ![User 2 blocked from booking overlapping seats](assets/user2-trying-to-bookthesameticketasuser1.png) |

### Booking & Dual-Path Payment Lifecycle

![Rail Yatra Booking and Payment Lifecycle](assets/booking-payment-lifecycle.svg)

> **Razorpay `expire_by` Note:** Razorpay requires hosted Payment Link `expire_by` to be at least 15 minutes in the future. `payment.service.ts` sets `expire_by = max(lockExpiresAt, now + 16 min)` while enforcing the database seat hold strictly at `BOOKING_TTL_SECONDS` (`600s` / 10 minutes). If a user completes that Payment Link between minutes 10 and 16 after expiry, `confirmSeats` returns `0` updated rows (`"lockExpiresAt" > NOW()`), the booking stays `EXPIRED`, the payment is recorded `CAPTURED`, and exactly one `ISSUE_REFUND` job is queued.

---

## 9. Configuration Reference

### Backend (`rail-genie/backend/.env.example`)


| Variable                                      | Required / Default                                  | Purpose                                                                           |
| --------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------- |
| `PORT`                                        | Default`3000`                                       | HTTP server port                                                                  |
| `NODE_ENV`                                    | `development|test|production` (`development`)       | Enforces production safety checks                                                 |
| `LOG_LEVEL`                                   | `fatal|error|warn|info|debug|trace|silent` (`info`) | Pino verbosity                                                                    |
| `DATABASE_URL`                                | Required URL                                        | Neon pooled connection string for runtime queries                                 |
| `DIRECT_DATABASE_URL`                         | Required URL                                        | Neon direct URL for Prisma migrations & LangGraph checkpoints                     |
| `REDIS_URL`                                   | Optional URL                                        | Enables Redis rate limits, OTP cache, and SSE Pub/Sub                             |
| `ALLOWED_ORIGINS`                             | Comma list (`""`)                                   | CORS + MCP Origin allowlist                                                       |
| `ALLOWED_HOSTS`                               | Optional comma list                                 | MCP Host header allowlist (defaults to`localhost,127.0.0.1,[::1]`)                |
| `FRONTEND_URL`                                | Required URL                                        | Razorpay callback URLs, email links, MCP`webUrl`                                  |
| `JWT_ACCESS_SECRET`                           | Required (`>= 32` chars)                            | Access JWT signing secret (must differ from refresh secret)                       |
| `JWT_REFRESH_SECRET`                          | Required (`>= 32` chars)                            | Refresh JWT signing secret                                                        |
| `ACCESS_TOKEN_EXP`                            | Default`15m`                                        | Access token TTL                                                                  |
| `REFRESH_TOKEN_EXP`                           | Default`7d`                                         | Refresh token TTL                                                                 |
| `OTP_TTL`                                     | Default`300`                                        | OTP expiry in seconds                                                             |
| `OTP_HMAC_SECRET`                             | Required (`>= 32` chars)                            | HMAC-SHA256 secret for OTP hashing                                                |
| `OTP_RATE_MAX_PER_HOUR`                       | Default`5`                                          | Max OTP requests per email per hour                                               |
| `OTP_MAX_VERIFY_ATTEMPTS`                     | Default`5`                                          | Max wrong OTP attempts before invalidation                                        |
| `GOOGLE_CLIENT_ID`                            | Optional                                            | Enables Google ID-token verification                                              |
| `EMAIL_PROVIDER`                              | `console|sendgrid` (`console`)                      | Transactional email transport                                                     |
| `SENDGRID_API_KEY`                            | Required if`sendgrid`                               | SendGrid API key                                                                  |
| `MAIL_FROM`                                   | Required if`sendgrid`                               | Verified sender address                                                           |
| `PAYMENT_GATEWAY`                             | `razorpay|sandbox` (`sandbox`)                      | Cannot be`sandbox` when `NODE_ENV=production`                                     |
| `RAZORPAY_KEY_ID`                             | Required if`razorpay`                               | Razorpay key ID                                                                   |
| `RAZORPAY_KEY_SECRET`                         | Required if`razorpay`                               | Razorpay key secret & checkout signature verification                             |
| `RAZORPAY_WEBHOOK_SECRET`                     | Required if`razorpay`                               | Razorpay webhook HMAC secret                                                      |
| `ALLOW_SANDBOX_PAYMENT`                       | `true|false` (`false`)                              | Must be`false` in `production`                                                    |
| `ENABLE_EVAL_TOKEN_ROUTE`                     | `true|false` (`false`)                              | Enables`POST /api/eval/token` outside `production`                                |
| `BEDROCK_AWS_REGION`                          | Optional                                            | AWS region for`ChatBedrockConverse`                                               |
| `BEDROCK_MODEL_ID`                            | Optional                                            | Foundation model ID (e.g., Claude Sonnet / Haiku)                                 |
| `BEDROCK_INFERENCE_PROFILE_ARN`               | Optional                                            | Optional cross-region inference profile ARN                                       |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | Optional                                            | Standard AWS SigV4 credentials                                                    |
| `AWS_BEARER_TOKEN_BEDROCK`                    | Optional                                            | Alternate Bedrock bearer token (stripped if blank so SigV4 works)                 |
| `BOOKING_TTL_SECONDS`                         | Default`600`                                        | Seat hold TTL (10 minutes)                                                        |
| `BOOKING_EXPIRY_CHECK_INTERVAL_MS`            | Default`30000`                                      | Configured booking expiry check interval (worker sweep constant runs at`15000ms`) |
| `MCP_TOKEN_DEFAULT_TTL_DAYS`                  | Default`30`                                         | Default expiry window for new`rg_pat_` tokens                                     |

### Frontend (`rail-genie/frontend/.env.example`)


| Variable                | Example Value                  | Notes                                                                                                                                                                                                                                                                                                           |
| ----------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_API_BASE_URL`     | `http://localhost:3000/api/v1` | *Note:* actual backend mounts routes at `/api/*` (not `/api/v1`); point to `http://localhost:3000/api` (or leave unset to use Vite proxy). Also note `vite.config.ts` proxies `/api` and `/mcp` to `http://localhost:4000` while backend `.env.example` defaults to `PORT=3000` — align ports in local `.env`. |
| `VITE_GOOGLE_CLIENT_ID` | `""`                           | Optional Google Sign-In client ID                                                                                                                                                                                                                                                                               |
| `VITE_RAZORPAY_KEY_ID`  | `""`                           | Public Razorpay key ID for Checkout modal                                                                                                                                                                                                                                                                       |

---

## 10. Error Taxonomy (`backend/src/shared/errors.ts`)


| `AppError` Subclass       | HTTP  | Representative`ERROR_CODES`                                                                                                                                                                              | MCP Recovery / Retryability                                                                                                                  |
| ------------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `BadRequestError`         | `400` | `BAD_REQUEST`, `INVALID_JSON`, `PAYMENT_FAILED`, `PAYMENT_SIGNATURE_INVALID`, `WEBHOOK_VERIFICATION_FAILED`                                                                                              | Non-retryable without fixing request/gateway call                                                                                            |
| `UnauthorizedError`       | `401` | `UNAUTHORIZED`, `TOKEN_EXPIRED`, `TOKEN_INVALID`, `INVALID_CREDENTIALS`, `MCP_UNAUTHORIZED`                                                                                                              | Refresh token or re-issue valid`rg_pat_` key                                                                                                 |
| `ForbiddenError`          | `403` | `FORBIDDEN`, `CORS_FORBIDDEN`, `OAUTH_ONLY_ACCOUNT`                                                                                                                                                      | Insufficient role or disallowed origin                                                                                                       |
| `NotFoundError`           | `404` | `NOT_FOUND`, `STATION_NOT_FOUND`, `TRAIN_NOT_FOUND`, `BOOKING_NOT_FOUND`                                                                                                                                 | Refresh ID via search or`list_my_bookings`                                                                                                   |
| `ConflictError`           | `409` | `CONFLICT`, `ACCOUNT_ALREADY_EXISTS`, `SEAT_UNAVAILABLE`, `SEATS_UNAVAILABLE`, `SEATS_LOCKED`, `CONFIRMATION_INVALID`, `CONFIRMATION_EXPIRED`, `STALE_STATE`, `BOOKING_EXPIRED`, `BOOKING_INVALID_STATE` | Actionable: pick alternate seats (`SEATS_UNAVAILABLE`), retry briefly (`SEATS_LOCKED`), or re-run `preview_booking` (`CONFIRMATION_EXPIRED`) |
| `ValidationError`         | `422` | `VALIDATION_ERROR`, `OTP_INVALID`, `OTP_EXPIRED`, `OTP_MAX_ATTEMPTS`                                                                                                                                     | Fix Zod schema violations or request new OTP                                                                                                 |
| `TooManyRequestsError`    | `429` | `RATE_LIMITED`, `TOO_MANY_REQUESTS`, `OTP_RATE_LIMITED`                                                                                                                                                  | Respect`retryAfter` seconds                                                                                                                  |
| `InternalServerError`     | `500` | `SERVER_ERROR`, `AGENT_ERROR`                                                                                                                                                                            | Operational=false; inspect`x-correlation-id` logs                                                                                            |
| `ServiceUnavailableError` | `503` | `SERVICE_UNAVAILABLE`                                                                                                                                                                                    | Retryable transient dependency issue                                                                                                         |
| `GatewayTimeoutError`     | `504` | `GATEWAY_TIMEOUT`                                                                                                                                                                                        | Retryable upstream timeout                                                                                                                   |

Additional MCP-only / guardrail code emitted by `loop.guard.ts`: `MAX_TOOL_STEPS_REACHED`.

---

## 11. Security & AI Safety Controls

- **Authentication & Secret Hygiene:** Mandatory `>= 32` char secrets via `zod/v4`; `JWT_ACCESS_SECRET !== JWT_REFRESH_SECRET`; `bcrypt` password hashing; SHA-256 hashed MCP PATs (`rg_pat_…`); `ALLOW_SANDBOX_PAYMENT` and `ENABLE_EVAL_TOKEN_ROUTE` forcefully rejected in `production`.
- **Rate Limiting:** IP-keyed limits on public auth/search/availability endpoints; `(userId, route/Mcp-Name)`-keyed limits on authenticated bookings, chat, admin, and `/mcp` (`120/min`) — avoiding shared-NAT IP starvation.
- **DNS Rebinding & CORS Protection:** `@modelcontextprotocol/express` SDK v2 `hostHeaderValidation` and `originValidation` guard `/mcp`. CORS explicitly allows `Authorization`, `Content-Type`, `MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`, and `x-correlation-id`.
- **Indirect Prompt-Injection Defense:** `promptSanitizer.ts` sanitizes untrusted `Station.description` and `Train.notice` strings and exposes `sanitizedFlag` in API responses, MCP `structuredContent`, and the UI `ToolTraceList` shield badge.
- **Deterministic Booking Confirmation Gate:** `evaluateConfirmationGate` (`guardrails/confirmation.guard.ts`) validates active preview existence, unused status, expiry, exact `confirmationId`, exact payload equality (schedule, stations, sorted `seatIds`, passengers), and explicit English/Hinglish affirmative text while rejecting negations and `?` questions.
- **Cross-Tenant Isolation:** Every booking, payment, MCP token, and chat history lookup filters by verified `userId` / `ownerUserId`.

---

## 12. Observability, Operations & Testing Strategy

### Observability

- **Structured Logging:** Pino JSON logs emit `service`, `env`, `correlationId`, route/method/latency, job status, and Bedrock `inputTokens`/`outputTokens`/`estimatedCostUsd`.
- **Correlation Propagation:** `correlationIdMiddleware` generates/echoes `x-correlation-id` -> binds Pino child logger -> forwards into in-process `/mcp` calls -> stores in `jobs.correlationId`.
- **Graceful Shutdown:** Both `server.ts` (10s force-exit guard) and `worker.ts` (drains `activeTasks`) trap `SIGTERM`/`SIGINT` to close MCP handlers, checkpointer pool, Prisma/pg pool, and Redis cleanly.
- **Health Endpoint:** `GET /health` checks live database connectivity (`200` / `503`) with uptime and timestamp.

### Verified Test Inventory (`rail-genie/backend/tests/`)


| Suite                 | File(s)                                                                                                                                                                                  | Scope                                                                                                                                                                                                                                              | Execution Status                                                                                                              |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Unit — Core (8)**  | `errors.test.ts`, `otp.test.ts`, `promptSanitizer.test.ts`, `searchSchemas.test.ts`, `bookingFare.test.ts`, `segmentOverlap.test.ts`, `casConflict.test.ts`, `paymentSignatures.test.ts` | Error hierarchy, HMAC OTP, injection neutralization, Zod v4 search,`Decimal` fare, half-open intervals, CAS conflict handling, timing-safe HMAC                                                                                                    | Executed via`npm test`                                                                                                        |
| **Unit — Agent (5)** | `agent/confirmationGuard.test.ts`, `agent/prompts.test.ts`, `agent/eventMapper.test.ts`, `agent/graph.test.ts`, `agent/edges.test.ts`                                                    | English/Hinglish confirmation gate, IST prompt builder, SSE event mapping,`StateGraph` loop cap & mocked turn flow, conditional edge routing                                                                                                       | Executed via`npm test`                                                                                                        |
| **Integration (1)**   | `tests/integration/mcp.test.ts`                                                                                                                                                          | `@modelcontextprotocol/client` verifies missing token → `401`, `tools/list` returns 8 tools, `create_booking` without `confirmationId` fails, `preview_booking -> create_booking` succeeds with mocked services                                   | Executed via`npm test`                                                                                                        |
| **Concurrency (1)**   | `tests/concurrency/bookingConcurrency.test.ts`                                                                                                                                           | 4 tests: 20-way overlapping segment race (`1` win, `19` 409s), simultaneous `1→3` + `3→5` success, late-capture after expiry auto-refund, 5-way duplicate webhook & idempotency race                                                             | **Skipped without `TEST_DATABASE_URL`** (run explicitly via `npm run test:concurrency` against an isolated Postgres database) |
| **AI Evals (1)**      | `tests/evals/runEvals.ts`                                                                                                                                                                | 33 test cases across 8 categories (Hinglish, typo stations, senior berths, multi-turn swaps, ambiguous clarify, lock-expiry recovery, cancellation guard, prompt-injection traps on seeded trains`12301`/`12952`); outputs JSON + Markdown reports | Run explicitly via`npm run evals` with live server + Bedrock + `ENABLE_EVAL_TOKEN_ROUTE=true`                                 |
