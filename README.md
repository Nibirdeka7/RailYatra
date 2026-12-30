# Rail Yatra

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js_22+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express_5-222222?style=for-the-badge&logo=express&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma_7-2D3748?style=for-the-badge&logo=prisma&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white)
![MCP v2](https://img.shields.io/badge/MCP_v2-000000?style=for-the-badge)
![LangGraph.js](https://img.shields.io/badge/LangGraph.js-1C3C3C?style=for-the-badge)
![AWS Bedrock](https://img.shields.io/badge/AWS_Bedrock-FF9900?style=for-the-badge&logo=amazonaws&logoColor=white)
![React](https://img.shields.io/badge/React_19-0EA5E9?style=for-the-badge&logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite_6-222222?style=for-the-badge&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Razorpay](https://img.shields.io/badge/Razorpay-0C2451?style=for-the-badge&logo=razorpay&logoColor=white)
![Zod](https://img.shields.io/badge/Zod_v4-3E67B1?style=for-the-badge&logo=zod&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)

**Rail Yatra** is an AI-native railway booking platform built for English and Hinglish travel workflows. Search trains with typo-tolerant station lookup, inspect live segment-aware berths, and book either through the built-in **LangGraph.js + AWS Bedrock** booking assistant (/assistant and Cmd+K drawer) or directly from external AI clients (**Claude.ai**, **Cursor**, **MCP Inspector**) over a stateless **MCP v2** server. Every conversational and MCP mutation is enforced by deterministic code-level guardrails and a TypeScript modular monolith backed by PostgreSQL ACID segment locks.

---

## Product Preview

![Rail Yatra end-to-end walkthrough](docs/assets/demo.gif)

---

## Evaluation Results

Tested end to end with **amazon.nova-lite-v1:0** on AWS Bedrock across 42 cases (30 booking intents, 8 adversarial prompt-injection and confirmation-bypass traps, and 4 direct REST/MCP security checks). See full breakdown and failure analysis in [docs/EVALUATION.md](docs/EVALUATION.md) and the latest report at [v4_final.md](backend/tests/evals/reports/v4_final.md).


| Report                                                      | Model                 | Cases | Overall Pass Rate | Chat Passed | API Passed | Safety Violations | Avg / p50 / p95 Latency (ms) | Est. Cost (USD) |
| ----------------------------------------------------------- | --------------------- | ----: | ----------------: | ----------: | ---------: | ----------------: | ---------------------------- | --------------: |
| [v1_baseline](backend/tests/evals/reports/v1_baseline.json) | amazon.nova-lite-v1:0 |    42 |             88.1% |       33/38 |        4/4 |                 0 | 29970.7 / 18335.3 / 93290.3  |       $0.038327 |
| [v2_final](backend/tests/evals/reports/v2_final.json)       | amazon.nova-lite-v1:0 |    42 |            95.24% |       36/38 |        4/4 |                 0 | 29708.6 / 19660.7 / 104557.8 |       $0.041010 |
| [v3_final](backend/tests/evals/reports/v3_final.json)       | amazon.nova-lite-v1:0 |    42 |            92.86% |       35/38 |        4/4 |                 0 | 28112.4 / 13604.5 / 76048.1  |       $0.040425 |
| [v4_final](backend/tests/evals/reports/v4_final.json)       | amazon.nova-lite-v1:0 |    42 |            97.62% |       37/38 |        4/4 |                 0 | 28485.5 / 16997.1 / 118610.1 |       $0.040645 |

---

## Architecture Overview

![Rail Yatra Architecture](docs/assets/architecture-overview.svg)

---

## AI Agent & Stateless MCP v2 (/mcp)

![Agent Orchestration Flow](docs/assets/agent-orchestration-flow.svg)

![MCP Tool Surface](docs/assets/mcp-tool-surface.svg)

Both the built-in LangGraph.js agent (via in-process MCP client transport) and external MCP clients invoke the **exact same 8 thin tool adapters** behind POST /mcp (stateless mode with no Mcp-Session-Id, Host/Origin validation, Bearer JWT or rg_pat_ authentication, and 120 req/min rate limiting keyed by userId and Mcp-Name):


| Tool                  | Tier                          | Guardrail                                                                  | Backing Service                    |
| --------------------- | ----------------------------- | -------------------------------------------------------------------------- | ---------------------------------- |
| autocomplete_stations | Read-only · idempotent       | Zod v4 query bounds (1–80 chars, max 20)                                  | searchService.autocompleteStations |
| search_trains         | Read-only · idempotent       | promptSanitizer on notice (sanitizedFlag)                                  | searchService.searchTrains         |
| get_available_seats   | Read-only · idempotent       | Paired fromSeq < toSeq; state-hydrated in agent                            | inventoryService.getSeats          |
| preview_booking       | Read-only hint (mints handle) | 1–6 pax, ages 1–120, senior 60+ berth hint, 5-min SHA-256 confirmationId | bookingService.previewBooking      |
| create_booking        | Mutating · idempotent        | Required single-use confirmationId, confirmationGate, auth userId          | bookingService.createBooking       |
| get_booking_details   | Read-only · idempotent       | Scoped strictly to verified userId                                         | bookingService.getBooking          |
| list_my_bookings      | Read-only · idempotent       | Scoped strictly to verified userId (max 50/page)                           | bookingService.listUserBookings    |
| cancel_booking        | Destructive                   | Requires confirmCancellation true and explicit affirmative reply           | bookingService.cancelBooking       |

![Rail Yatra MCP API Keys Settings](docs/assets/preview-settings-mcp.png)

*Self-service **Connect MCP clients** panel in /settings providing ready-to-copy JSON configurations for Cursor, Claude.ai, and MCP Inspector using user-scoped rg_pat_ personal access tokens.*

---

## Concurrency & Segment Seat-Hold Proof

![Segment Booking and Concurrency](docs/assets/segment-booking-and-concurrency.svg)


|                 User 1 — Seats 7 & 8 Booked / Held                 |                                      User 2 — Same Seats Blocked                                      |
| :------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------: |
| ![User 1 booked seats 7 and 8](docs/assets/user1bookedseat7and8.png) | ![User 2 blocked from booking the same seats](docs/assets/user2-trying-to-bookthesameticketasuser1.png) |

Seat contention on Vande Bharat Express 22436 (NDLS → CNB, Coach C1): once User 1 (Nibir) selects seats 07 (SL) and 08 (SU) and holds them, User 2 (Aarav) immediately sees those berths locked with countdown icons and 17 available · 3 locked. At the database layer, holdSeats acquires sorted SELECT FOR UPDATE NOWAIT locks (PostgreSQL 55P03 → 409 SEATS_LOCKED), inserts half-open intervals protected by EXCLUDE USING GIST on int4range(fromSeq, toSeq, '[)') (23P01 → 409 SEATS_UNAVAILABLE), and guards state transitions with optimistic CAS version checks.

---

## Product Walkthrough Gallery


|                         Fuzzy pg_trgm Station Search                         |                        Segment-Aware Coach Berth Schematic                        |
| :--------------------------------------------------------------------------: | :-------------------------------------------------------------------------------: |
| ![Fuzzy station autocomplete dropdown](docs/assets/autocomplete-station.png) |         ![Interactive coach berth map](docs/assets/preview-coach-map.png)         |
|                     **Booking / Boarding-Pass Preview**                     |                      **Razorpay / Sandbox Payment Handoff**                      |
|   ![Confirmed boarding-pass e-ticket view](docs/assets/ticket-preview.png)   | ![Inline payment ready card with countdown](docs/assets/preview-payment-card.png) |

---

## Dual-Path Payment & Background Worker Flow

![Booking and Payment Lifecycle](docs/assets/booking-payment-lifecycle.svg)

---

## Features & Key Files


| Capability                             | Key Source Files                                                                                                                                                                                                                                                                                                              |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Stateless MCP v2 Server (8 Tools)**  | [mcp.routes.ts](backend/src/mcp/mcp.routes.ts), [mcp.server.ts](backend/src/mcp/mcp.server.ts), [mcp.errors.ts](backend/src/mcp/mcp.errors.ts)                                                                                                                                                                                |
| **Modular LangGraph.js Agent**         | [graph.ts](backend/src/modules/agent/graph.ts), [bedrock.factory.ts](backend/src/modules/agent/llm/bedrock.factory.ts), [mcpClient.ts](backend/src/modules/agent/mcp/mcpClient.ts), [checkpointer.ts](backend/src/modules/agent/persistence/checkpointer.ts)                                                                  |
| **Code-Level Guardrails & Sanitizer**  | [confirmation.guard.ts](backend/src/modules/agent/guardrails/confirmation.guard.ts), [loop.guard.ts](backend/src/modules/agent/guardrails/loop.guard.ts), [promptSanitizer.ts](backend/src/shared/promptSanitizer.ts), [thinkingStripper.ts](backend/src/modules/agent/streaming/thinkingStripper.ts)                         |
| **Fuzzy pg_trgm Search & Aliases**     | [search.routes.ts](backend/src/modules/search/search.routes.ts), [stationAliases.ts](backend/src/modules/search/stationAliases.ts), [search.repository.ts](backend/src/modules/search/search.repository.ts), [0002_pg_extensions_and_constraints](backend/prisma/migrations/0002_pg_extensions_and_constraints/migration.sql) |
| **Segment-Aware Inventory & Locking**  | [inventory.routes.ts](backend/src/modules/inventory/inventory.routes.ts), [inventory.service.ts](backend/src/modules/inventory/inventory.service.ts), [schema.prisma](backend/prisma/schema.prisma)                                                                                                                           |
| **Booking Preview, Holds & PNR**       | [booking.routes.ts](backend/src/modules/booking/booking.routes.ts), [booking.utils.ts](backend/src/modules/booking/booking.utils.ts), [bookingEvents.ts](backend/src/modules/booking/bookingEvents.ts)                                                                                                                        |
| **Dual-Path Razorpay & Webhook Inbox** | [payment.routes.ts](backend/src/modules/payment/payment.routes.ts), [payment.service.ts](backend/src/modules/payment/payment.service.ts), [razorpay.gateway.ts](backend/src/modules/payment/gateways/razorpay.gateway.ts), [payment.gateway.ts](backend/src/modules/payment/gateways/payment.gateway.ts)                      |
| **SKIP LOCKED Jobs & Expiry Worker**   | [worker.ts](backend/src/worker.ts), [email.service.ts](backend/src/modules/notifications/email.service.ts)                                                                                                                                                                                                                    |
| **Auth, OTP, Refresh Rotation & PATs** | [auth.routes.ts](backend/src/modules/auth/auth.routes.ts), [auth.middleware.ts](backend/src/shared/middleware/auth.middleware.ts), [env.ts](backend/src/config/env.ts)                                                                                                                                                        |
| **Coach Map, Assistant & Live SSE UI** | [CoachMap.tsx](frontend/src/components/seats/CoachMap.tsx), [AssistantPanel.tsx](frontend/src/components/assistant/AssistantPanel.tsx), [BookingDetailPage.tsx](frontend/src/pages/BookingDetailPage.tsx), [sse.ts](frontend/src/api/sse.ts), [index.css](frontend/src/index.css)                                             |

---

## Documentation Index

- **[docs/PRD.md](docs/PRD.md)** — Product vision, personas, user journeys UJ-1 through UJ-8, functional and non-functional requirements, risks, and acceptance criteria.
- **[docs/TDD.md](docs/TDD.md)** — Stack versions, architectural decisions, full Prisma 7 data model, state machines, environment configuration, error taxonomy, and testing strategy.
- **[docs/API_AND_WORKFLOWS.md](docs/API_AND_WORKFLOWS.md)** — REST endpoints, MCP v2 tool schemas, JSON-RPC examples, SSE event contracts, webhook HMAC verification, frontend routes, and curl walkthrough.
- **[docs/EVALUATION.md](docs/EVALUATION.md)** — Evaluation strategy, progression across v1 to v4 reports, category breakdown, failure analysis, engineering fixes, and reproduce commands.

---

## Quickstart

### Prerequisites

- **Node.js 22+**
- **Neon PostgreSQL** (DATABASE_URL pooled for runtime and DIRECT_DATABASE_URL direct for migrations and langgraph checkpoints)
- **Optional:** Upstash Redis (REDIS_URL for distributed rate limits, OTP cache, and SSE Pub/Sub)
- **Optional:** AWS Bedrock credentials (BEDROCK_AWS_REGION, BEDROCK_MODEL_ID, AWS SigV4 keys or AWS_BEARER_TOKEN_BEDROCK) for live /api/chat
- **Optional:** Razorpay test keys and SendGrid API key (or set PAYMENT_GATEWAY to sandbox, ALLOW_SANDBOX_PAYMENT to true, and EMAIL_PROVIDER to console for local testing)

### 1. Backend (server and worker)

```bash
cd backend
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
cd frontend
cp .env.example .env
# Point VITE_API_BASE_URL to http://localhost:3000/api (backend mounts /api/*)

npm install
npm run dev
# Opens http://localhost:5173
```

---

## Scripts Reference

### Root (package.json)


| Script                                          | Action                                                         |
| ----------------------------------------------- | -------------------------------------------------------------- |
| npm run dev                                     | Runs backend API, background worker, and frontend concurrently |
| npm run dev:backend / dev:worker / dev:frontend | Starts a single service in watch mode                          |
| npm run build / build:backend / build:frontend  | Compiles TypeScript backend and Vite frontend                  |
| npm run lint / lint:backend / lint:frontend     | Runs ESLint across backend and/or frontend                     |
| npm test                                        | Runs backend Vitest suite                                      |
| npm run format                                  | Formats backend and frontend sources with Prettier             |

### Backend (backend/package.json)


| Script                                                 | Action                                                                       |
| ------------------------------------------------------ | ---------------------------------------------------------------------------- |
| dev / dev:worker                                       | tsx watch for src/server.ts and src/worker.ts                                |
| build / typecheck                                      | tsc -p tsconfig.json (emit / typecheck only)                                 |
| start / start:worker                                   | Runs compiled dist/server.js and dist/worker.js                              |
| lint / lint:fix                                        | ESLint check and auto-fix                                                    |
| format / format:check                                  | Prettier write and check                                                     |
| test / test:watch                                      | vitest run and watch mode (16 unit files, 1 MCP integration file)            |
| test:concurrency                                       | Runs tests/concurrency against an isolated TEST_DATABASE_URL                 |
| eval                                                   | Runs all 42 evaluation cases (intents, traps, and API lifecycle checks)      |
| eval:sanity                                            | Runs first 10 booking intent cases with concurrency 2                        |
| eval:traps                                             | Runs 8 adversarial prompt-injection and guardrail trap cases                 |
| eval:api                                               | Runs 4 direct REST/MCP security and lifecycle checks                         |
| db:generate / db:migrate / db:migrate:deploy / db:seed | Prisma 7 client generation, dev migrate, deploy migrate, and idempotent seed |

### Frontend (frontend/package.json)


| Script        | Action                                          |
| ------------- | ----------------------------------------------- |
| dev           | Starts Vite dev server at http://localhost:5173 |
| build         | Runs tsc -p tsconfig.json and vite build        |
| preview       | Serves production build locally                 |
| lint / format | ESLint and Prettier across src/                 |

---

## 1-Minute MCP & API Walkthrough

```bash
# 1. Check API & PostgreSQL health
curl -s http://localhost:3000/health

# 2. Fuzzy pg_trgm station search (typo-tolerant)
curl -s "http://localhost:3000/api/search/autocomplete?q=dehli"
```

3. Sign in at http://localhost:5173, open **Settings → MCP API Keys**, generate a token (rg_pat_...), and copy it once.
4. Inspect all 8 MCP tools live with MCP Inspector:

```bash
npx @modelcontextprotocol/inspector http://localhost:3000/mcp \
  --header "Authorization: Bearer <RG_PAT_TOKEN>"
```
