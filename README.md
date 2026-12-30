# Rail Yatra

![TypeScript](https://img.shields.io/badge/TypeScript-5.8-0B1220?style=for-the-badge&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22%2B-047857?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5.1-0B1220?style=for-the-badge&logo=express&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-7.10-1D4ED8?style=for-the-badge&logo=prisma&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-pg__trgm_%2B_btree__gist-1D4ED8?style=for-the-badge&logo=postgresql&logoColor=white)
![MCP](https://img.shields.io/badge/MCP_v2-2026--07--28-0B1220?style=for-the-badge)
![LangGraph.js](https://img.shields.io/badge/LangGraph.js-1.8-475467?style=for-the-badge)
![AWS Bedrock](https://img.shields.io/badge/AWS_Bedrock-Converse-B45309?style=for-the-badge&logo=amazonaws&logoColor=white)
![React](https://img.shields.io/badge/React-19.1-1D4ED8?style=for-the-badge&logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6.3-0B1220?style=for-the-badge&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4.3-1D4ED8?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Razorpay](https://img.shields.io/badge/Razorpay-2.9-047857?style=for-the-badge)
![Zod](https://img.shields.io/badge/Zod-v4.0-0B1220?style=for-the-badge)
![Vitest](https://img.shields.io/badge/Vitest-5.1-047857?style=for-the-badge&logo=vitest&logoColor=white)

**Rail Yatra** is an AI-native railway booking platform built for English and Hinglish travel workflows. Search trains with typo-tolerant station lookup, inspect live segment-aware berths, and book either through the built-in **LangGraph.js + AWS Bedrock** booking assistant (`/assistant` & `⌘K` drawer) or directly from external AI clients (**Claude.ai**, **Cursor**, **MCP Inspector**) over a stateless **MCP v2 (`2026-07-28`)** server. Every conversational and MCP mutation is enforced by deterministic code-level guardrails and a zero-Docker TypeScript modular monolith backed by PostgreSQL ACID segment locks.

---

## Product Preview

Watch the end-to-end walkthrough:

![Rail Yatra Assistant End-to-End Walkthrough](docs/assets/demo.gif)



---

## Architecture Overview

![Rail Yatra Architecture](docs/assets/architecture-overview.svg)

---

## AI Agent & Stateless MCP v2 (`/mcp`)

![Agent Orchestration Flow](docs/assets/agent-orchestration-flow.svg)

![MCP Tool Surface](docs/assets/mcp-tool-surface.svg)

Both the built-in LangGraph.js agent (via in-process `@modelcontextprotocol/client`) and external MCP clients invoke the **exact same 8 thin tool adapters** behind `POST /mcp` (`legacy: 'stateless'`, no `Mcp-Session-Id`, Host/Origin checks, Bearer JWT or `rg_pat_` auth, and `120 req/min` `(userId, Mcp-Name)` rate limiting):

| Tool | Tier | Guardrail | Backing Service |
| --- | --- | --- | --- |
| `autocomplete_stations` | Read-only · idempotent | Zod v4 query bounds (`1..80` chars, max `20`) | `searchService.autocompleteStations` |
| `search_trains` | Read-only · idempotent | `promptSanitizer` on `notice` (`sanitizedFlag`) | `searchService.searchTrains` |
| `get_available_seats` | Read-only · idempotent | Requires paired `fromSeq < toSeq` when set | `inventoryService.getSeats` |
| `preview_booking` | Read-only hint (mints handle) | `1..6` pax, ages `1..120`, senior `60+` berth hint, 5-min SHA-256 `confirmationId` | `bookingService.previewBooking` |
| `create_booking` | Mutating · idempotent | Required single-use `confirmationId` + `confirmationGate` + auth `userId` | `bookingService.createBooking` |
| `get_booking_details` | Read-only · idempotent | Scoped strictly to verified `userId` | `bookingService.getBooking` |
| `list_my_bookings` | Read-only · idempotent | Scoped strictly to verified `userId` (max `50`/page) | `bookingService.listUserBookings` |
| `cancel_booking` | Destructive | Requires `confirmCancellation: true` + explicit affirmative reply | `bookingService.cancelBooking` |

![Rail Yatra MCP API Keys Settings](docs/assets/preview-settings-mcp.png)

*Self-service **Connect MCP clients** panel in `/settings` providing ready-to-copy JSON configurations for Cursor, Claude.ai, and MCP Inspector using user-scoped `rg_pat_` personal access tokens.*

---

## Concurrency & Segment Seat-Hold Proof

![Segment Booking and Concurrency](docs/assets/segment-booking-and-concurrency.svg)

| User 1 — Seats 7 & 8 Booked / Held | User 2 — Same Seats Blocked |
| :---: | :---: |
| ![User 1 booked seats 7 and 8](docs/assets/user1bookedseat7and8.png) | ![User 2 blocked from booking the same seats](docs/assets/user2-trying-to-bookthesameticketasuser1.png) |

Seat contention on Vande Bharat Express `22436` (`NDLS → CNB`, Coach `C1`): once User 1 (`Nibir`) selects seats `07` (`SL`) and `08` (`SU`) and holds them, User 2 (`Aarav`) immediately sees those berths locked with countdown icons and `17 available · 3 locked`. At the database layer, `holdSeats` acquires sorted `SELECT ... FOR UPDATE NOWAIT` locks (PostgreSQL `55P03` → `409 SEATS_LOCKED`), inserts half-open intervals protected by `EXCLUDE USING GIST` on `int4range("fromSeq", "toSeq", '[)')` (`23P01` → `409 SEATS_UNAVAILABLE`), and guards state transitions with optimistic CAS `version` checks.

---

## Product Walkthrough Gallery

| Fuzzy `pg_trgm` Station Search | Segment-Aware Coach Berth Schematic |
| :---: | :---: |
| ![Fuzzy station autocomplete dropdown](docs/assets/autocomplete-station.png) | ![Interactive coach berth map](docs/assets/preview-coach-map.png) |
| **Booking / Boarding-Pass Preview** | **Razorpay / Sandbox Payment Handoff** |
| ![Confirmed boarding-pass e-ticket view](docs/assets/ticket-preview.png) | ![Inline payment ready card with countdown](docs/assets/preview-payment-card.png) |

---

## Dual-Path Payment & Background Worker Flow

![Booking and Payment Lifecycle](docs/assets/booking-payment-lifecycle.svg)

---

## Features & Key Files

| Capability | Key Source Files |
| --- | --- |
| **Stateless MCP v2 Server (8 Tools)** | [mcp.routes.ts](backend/src/mcp/mcp.routes.ts), [mcp.server.ts](backend/src/mcp/mcp.server.ts), [mcp.errors.ts](backend/src/mcp/mcp.errors.ts) |
| **Modular LangGraph.js Agent** | [graph.ts](backend/src/modules/agent/graph.ts), [bedrock.factory.ts](backend/src/modules/agent/llm/bedrock.factory.ts), [mcpClient.ts](backend/src/modules/agent/mcp/mcpClient.ts), [checkpointer.ts](backend/src/modules/agent/persistence/checkpointer.ts) |
| **Code-Level Guardrails & Sanitizer** | [confirmation.guard.ts](backend/src/modules/agent/guardrails/confirmation.guard.ts), [loop.guard.ts](backend/src/modules/agent/guardrails/loop.guard.ts), [promptSanitizer.ts](backend/src/shared/promptSanitizer.ts) |
| **Fuzzy `pg_trgm` Station & Train Search** | [search.routes.ts](backend/src/modules/search/search.routes.ts), [search.schemas.ts](backend/src/modules/search/search.schemas.ts), [0002_pg_extensions_and_constraints](backend/prisma/migrations/0002_pg_extensions_and_constraints/migration.sql) |
| **Segment-Aware Inventory & Locking** | [inventory.routes.ts](backend/src/modules/inventory/inventory.routes.ts), [inventory.service.ts](backend/src/modules/inventory/inventory.service.ts), [schema.prisma](backend/prisma/schema.prisma) |
| **Booking Preview, Holds & PNR** | [booking.routes.ts](backend/src/modules/booking/booking.routes.ts), [booking.utils.ts](backend/src/modules/booking/booking.utils.ts), [bookingEvents.ts](backend/src/modules/booking/bookingEvents.ts) |
| **Dual-Path Razorpay & `webhook_inbox`** | [payment.routes.ts](backend/src/modules/payment/payment.routes.ts), [payment.service.ts](backend/src/modules/payment/payment.service.ts), [razorpay.gateway.ts](backend/src/modules/payment/gateways/razorpay.gateway.ts), [payment.gateway.ts](backend/src/modules/payment/gateways/payment.gateway.ts) |
| **`SKIP LOCKED` Jobs & Expiry Worker** | [worker.ts](backend/src/worker.ts), [email.service.ts](backend/src/modules/notifications/email.service.ts) |
| **Auth, OTP, Refresh Rotation & `rg_pat_`** | [auth.routes.ts](backend/src/modules/auth/auth.routes.ts), [auth.middleware.ts](backend/src/shared/middleware/auth.middleware.ts), [env.ts](backend/src/config/env.ts) |
| **Coach Map, Assistant & Live SSE UI** | [CoachMap.tsx](frontend/src/components/seats/CoachMap.tsx), [AssistantPanel.tsx](frontend/src/components/assistant/AssistantPanel.tsx), [BookingDetailPage.tsx](frontend/src/pages/BookingDetailPage.tsx), [sse.ts](frontend/src/api/sse.ts), [index.css](frontend/src/index.css) |

---

## Documentation Index

- **[docs/PRD.md](docs/PRD.md)** — Product vision, personas, `UJ-1`–`UJ-8`, functional/non-functional requirements, risks, and acceptance criteria.
- **[docs/TDD.md](docs/TDD.md)** — Stack versions, architectural rationale, full Prisma 7 data model, state machines, `.env.example` tables, error taxonomy, and test inventory.
- **[docs/API_AND_WORKFLOWS.md](docs/API_AND_WORKFLOWS.md)** — REST endpoints, MCP v2 tool schemas & JSON-RPC examples, SSE event contracts, webhook HMAC snippet, frontend routes, and `curl` walkthrough.

---

## Quickstart (Zero-Docker Cloud Setup)

### Prerequisites
- **Node.js `>= 22.0.0`**
- **Neon PostgreSQL** (`DATABASE_URL` pooled + `DIRECT_DATABASE_URL` direct for migrations and `langgraph` checkpoints)
- **Optional:** Upstash Redis (`REDIS_URL` — auth, OTP, rate limiting, and booking SSE all fall back cleanly when omitted)
- **Optional:** AWS Bedrock credentials (`BEDROCK_AWS_REGION`, `BEDROCK_MODEL_ID`, AWS SigV4 keys or `AWS_BEARER_TOKEN_BEDROCK`) for live `/api/chat`
- **Optional:** Razorpay test keys + SendGrid API key (or use `PAYMENT_GATEWAY=sandbox`, `ALLOW_SANDBOX_PAYMENT=true`, and `EMAIL_PROVIDER=console` for local dev)

### 1. Backend (`server` + `worker`)
```bash
cd rail-genie/backend
cp .env.example .env
# Populate DATABASE_URL, DIRECT_DATABASE_URL, FRONTEND_URL,
# JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, OTP_HMAC_SECRET (each >= 32 chars)
# Note: frontend/vite.config.ts proxies /api and /mcp to http://localhost:4000
#       (set PORT=4000 in backend/.env to use the proxy, or match VITE_API_BASE_URL)

npm install
npm run db:generate
npm run db:migrate:deploy
npm run db:seed

# Terminal 1 — HTTP API + /mcp + SSE
npm run dev

# Terminal 2 — Background Jobs (SKIP LOCKED) + 15s hold expiry sweep
npm run dev:worker
```

### 2. Frontend
```bash
cd rail-genie/frontend
cp .env.example .env
# Point VITE_API_BASE_URL to http://localhost:3000/api (note: backend mounts /api/*, not /api/v1)

npm install
npm run dev
# Opens http://localhost:5173
```

---

## Scripts Reference

### Root (`rail-genie/package.json`)
| Script | Action |
| --- | --- |
| `npm run dev` | Runs backend API, background worker, and frontend concurrently |
| `npm run dev:backend` / `dev:worker` / `dev:frontend` | Starts a single service in watch mode |
| `npm run build` / `build:backend` / `build:frontend` | Compiles TypeScript backend and Vite frontend |
| `npm run lint` / `lint:backend` / `lint:frontend` | Runs ESLint across backend and/or frontend |
| `npm test` | Runs backend Vitest suite |
| `npm run format` | Formats backend and frontend sources with Prettier |

### Backend (`rail-genie/backend/package.json`)
| Script | Action |
| --- | --- |
| `dev` / `dev:worker` | `tsx watch` for `src/server.ts` / `src/worker.ts` |
| `build` / `typecheck` | `tsc -p tsconfig.json` (emit / `--noEmit`) |
| `start` / `start:worker` | Runs compiled `dist/server.js` / `dist/worker.js` |
| `lint` / `lint:fix` | ESLint check / auto-fix |
| `format` / `format:check` | Prettier write / check |
| `test` / `test:watch` | `vitest run` / watch mode (13 unit + 1 MCP integration; concurrency skips without `TEST_DATABASE_URL`) |
| `test:concurrency` | `vitest run tests/concurrency` (requires isolated `TEST_DATABASE_URL`) |
| `evals` | Runs `tsx tests/evals/runEvals.ts` (33 eval cases across 8 categories) |
| `db:generate` / `db:migrate` / `db:migrate:deploy` / `db:seed` | Prisma 7 client generation, dev migrate, deploy migrate, and idempotent seed |

### Frontend (`rail-genie/frontend/package.json`)
| Script | Action |
| --- | --- |
| `dev` | Starts Vite dev server (`http://localhost:5173`) |
| `build` | `tsc -p tsconfig.json && vite build` |
| `preview` | Serves production build locally |
| `lint` / `format` | ESLint / Prettier across `src/` |

---

## 1-Minute MCP & API Walkthrough

```bash
# 1. Check API & PostgreSQL health
curl -s http://localhost:3000/health

# 2. Fuzzy pg_trgm station search (typo-tolerant)
curl -s "http://localhost:3000/api/search/autocomplete?q=dehli"
```

3. Sign in at `http://localhost:5173`, open **Settings → MCP API Keys**, generate a token (`rg_pat_…`), and copy it once.
4. Inspect all 8 MCP tools live with MCP Inspector:

```bash
npx @modelcontextprotocol/inspector http://localhost:3000/mcp \
  --header "Authorization: Bearer <RG_PAT_TOKEN>"
```
