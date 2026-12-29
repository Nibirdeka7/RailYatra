# Rail Genie (`rail-yatra`) Architecture

Standalone, production-ready TypeScript modular monolith for railway search, seat inventory, transactional booking, payments, notifications, MCP v2 server, and LangGraph.js AI agent (AWS Bedrock).

> **Runtime Note:** Targets Node.js 24 LTS (`>=22.0.0` supported locally), ESM (`"type": "module"`), Express 5, Prisma ORM 7 (pinned), Zod v4, Pino, and strict TypeScript (`"strict": true`, `"noUncheckedIndexedAccess": true`).

---

## Top-Level Layout

```text
rail-genie/
├── ARCHITECTURE.md
├── .gitignore
├── package.json              # Root convenience scripts (concurrently dev, build, lint, test)
├── backend/                  # Modular monolith (HTTP API + /mcp + SSE + background worker)
│   ├── src/
│   │   ├── server.ts         # Entry point 1: HTTP API + /mcp + SSE + raw-body webhooks
│   │   ├── worker.ts         # Entry point 2: Background jobs (SKIP LOCKED) + hold expiry sweep
│   │   ├── config/           # Env validation (zod/v4), db pool, pino logger, optional redis
│   │   ├── shared/           # Errors, asyncHandler, middleware, sanitizer, correlationId, utils
│   │   ├── modules/          # auth, catalog, search, inventory, booking, payment, notifications, agent
│   │   ├── mcp/              # Stateless 2026-07-28 MCP server + 8 thin tool adapters
│   │   ├── db/               # Prisma client factory, seed scripts
│   │   └── types/            # Express Request type augmentations
│   ├── prisma/               # schema.prisma + migrations/ (initialized in Prompt 2)
│   ├── tests/                # unit/, integration/, concurrency/, evals/
│   ├── .env.example
│   ├── tsconfig.json
│   ├── eslint.config.js
│   ├── .prettierrc
│   └── package.json
└── frontend/                 # React + TypeScript + Vite + Tailwind CSS + Zustand (Prompt 7)
    └── .env.example
```

---

## Strict Engineering Rules

### 1. Module Layering
Every domain module under `backend/src/modules/<module>/` follows a strict unidirectional layering:

```text
*.routes.ts -> *.controller.ts -> *.service.ts -> *.repository.ts
```

- **`*.routes.ts`**: Express router definitions, path bindings, auth/rate-limit middleware, request validation middleware.
- **`*.controller.ts`**: Parses validated HTTP input, reads verified auth context, calls the service layer, formats HTTP responses. No business rules or SQL/Prisma calls.
- **`*.service.ts`**: Domain logic, state transitions, orchestration, transaction boundaries (`prisma.$transaction`), emitting outbox/job records.
- **`*.repository.ts`**: Data-access queries only (Prisma / parameterized SQL). No HTTP objects, no business orchestration.

### 2. Data Ownership & Cross-Module Transactions
- Only a module's own `*.repository.ts` / `*.service.ts` may query or mutate its owned tables.
- Cross-module writes must go through the owning module's service/repository and accept the caller's Prisma transaction client (`tx`) so multi-step operations (e.g., booking hold + seat reservation + payment record + outbox job) remain strictly atomic.

### 3. Thin MCP Tool Adapters
- The MCP server under `backend/src/mcp/` (stateless `2026-07-28` transport with 8 tools) must contain **zero business logic**.
- Each tool handler validates its input schema, extracts verified auth context, delegates directly to the corresponding core module service, and serializes the result.

### 4. Never Trust Caller-Supplied Identity
- Never trust `userId` (or role/account ownership flags) from request bodies, query params, URL params, or MCP tool arguments.
- Always derive the acting user from the verified authentication context (`req.user` / verified JWT / MCP token context).

### 5. Secrets & Environment Hygiene
- Never copy `.env` secrets from the legacy root folders (`admin-service`, `api-gateway`, `booking-service`, `inventory-service`, `notification-service`, `payment-service`, `search-service`, `user-service`, `shared`, `frontend`).
- All runtime secrets live exclusively in gitignored `.env` files. Only `.env.example` placeholders are committed.
- Never hardcode fallback JWT secrets, HMAC secrets, webhook secrets, or API keys in source code.
- `backend/src/config/env.ts` validates every environment variable with `zod/v4` at startup and fails fast on invalid or unsafe configurations (e.g., sandbox payments or eval routes enabled in production).

### 6. Explicit Prisma ORM 7 Pinning
- Always pin Prisma ORM 7 packages explicitly when installing in Prompt 2:
  ```bash
  npm install prisma@7 @prisma/client@7 @prisma/adapter-pg@7
  ```
- Never run unpinned `npm install prisma` to prevent accidental major-version drift.

### 7. No Microservices Boilerplate
This is intentionally a **modular monolith** backed by PostgreSQL (Neon). Do **not** introduce:
- Kafka or external message brokers (use PostgreSQL transactional outbox / job table with `SELECT ... FOR UPDATE SKIP LOCKED` processed by `worker.ts`)
- Elasticsearch (use PostgreSQL full-text / trigram / indexed relational search)
- SagaLog orchestrators (use single-database ACID transactions)
- An `api-gateway` reverse proxy service (all HTTP routes, `/mcp`, SSE, and raw-body webhooks are served directly by `server.ts`)

---

## Observability & HTTP Conventions

- **Structured Logging**: Pino JSON logs with ISO timestamps and automatic redaction of credentials, tokens, cookies, OTPs, secrets, and signatures. `console.*` is disallowed by ESLint.
- **Correlation IDs**: `x-correlation-id` is accepted (if safe) or generated per request, attached to `req.correlationId`, echoed in response headers, and included in logs and error payloads.
- **CORS Headers**: Explicitly permits `Authorization`, `Content-Type`, `MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`, and `x-correlation-id`.
- **Error Hierarchy**: All operational errors extend `AppError` in `backend/src/shared/errors.ts` with typed `ERROR_CODES`. Internal error details and stack traces are never leaked to clients in production.
- **Graceful Shutdown**: Both `server.ts` and `worker.ts` handle `SIGTERM` and `SIGINT` cleanly, closing listeners/timers and disconnecting dependencies before exit.

---

## `modules/agent/` Folder Convention & Dependency Rules

The LangGraph.js conversational booking agent uses a strict layered module layout under `backend/src/modules/agent/`:

```text
modules/agent/
├── index.ts              # Public barrel (routers, graph builder, service, types)
├── agent.routes.ts       # Express routes (/api/chat, /api/chat/:conversationId, booking SSE)
├── agent.controller.ts   # Thin HTTP/SSE controllers (auth context, AbortController)
├── agent.service.ts      # Orchestrates turns, checkpointer setup, ownership & usage logging
├── agent.schemas.ts      # Zod v4 schemas + SSE envelope types
├── graph.ts              # Declarative StateGraph wiring only (nodes, edges, checkpointer)
├── state/                # LangGraph Annotation.Root schema & pure state helpers
├── prompts/              # Pure English/Hinglish system prompt modules + IST prompt builder
├── guardrails/           # Pure confirmation & loop-cap guards (enforced in code)
├── nodes/                # Dependency-injected node factories
├── edges/                # Pure conditional edge routers
├── mcp/                  # In-process @modelcontextprotocol/client wrapper & tool adapter
├── llm/                  # Bedrock Converse factory + pure token pricing/cost helpers
├── persistence/          # PostgresSaver (schema: "langgraph") + thread ownership checks
└── streaming/            # Typed SSE serializer, keep-alive, and event mappers
```

Dependency rules:
- `state/`, `prompts/`, `guardrails/`, and `llm/pricing.ts` remain **pure** (no imports from `nodes/`, `graph.ts`, or Express controllers).
- `graph.ts` stays strictly declarative — no inline prompts, Bedrock SDK setup, raw SSE writes, or tool execution logic.
- Node factories accept injected dependencies (`getModel`, `getMcpSession`, `emit`, `now`) so nodes and edges can be unit-tested without AWS or HTTP calls.
- Reuse shared utilities (`src/shared/errors.ts`, `src/shared/promptSanitizer.ts`) instead of duplicating them.
