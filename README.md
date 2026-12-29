# Rail Genie

Production-ready TypeScript modular monolith for Indian Railways search, segment-aware seat inventory, transactional bookings, Razorpay/sandbox payments, remote stateless **MCP v2 (`2026-07-28`)**, **LangGraph.js + AWS Bedrock** conversational agent (English & Hinglish), and a React + Vite + Tailwind CSS frontend.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for strict engineering rules and module layout.

---

## Local Zero-Docker Setup

### Prerequisites
- Node.js 22+ (Node 24 LTS recommended)
- A Neon PostgreSQL database (`DATABASE_URL` pooled + `DIRECT_DATABASE_URL` direct)
- Optional: Upstash/local Redis (`REDIS_URL` — auth, OTP, rate limiting, and booking SSE all work cleanly without Redis)
- Optional: AWS Bedrock credentials (for live `/api/chat` LLM inference)

### 1. Configure Environment
```powershell
cd rail-genie/backend
Copy-Item .env.example .env
# Fill DATABASE_URL, DIRECT_DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, OTP_HMAC_SECRET
# For local sandbox checkout without Razorpay:
#   PAYMENT_GATEWAY=sandbox
#   ALLOW_SANDBOX_PAYMENT=true
#   ENABLE_EVAL_TOKEN_ROUTE=true
```

```powershell
cd ../frontend
Copy-Item .env.example .env
```

### 2. Install, Migrate & Seed
```powershell
cd ../backend
npm install
npm run db:generate
npm run db:migrate:deploy
npm run db:seed
```

Seeded dev credentials (override via `SEED_ADMIN_*` / `SEED_DEMO_*`):
- **Admin:** `admin@railgenie.local` / `Admin@123456`
- **Demo User:** `demo@railgenie.local` / `Demo@123456`

### 3. Run Locally (3 Terminals or Root `concurrently`)
```powershell
# Terminal 1 — HTTP API + /mcp + SSE (port 3000 or set PORT=4000 to match Vite proxy)
cd rail-genie/backend
npm run dev

# Terminal 2 — Background Jobs & Booking Expiry Worker (SKIP LOCKED)
cd rail-genie/backend
npm run dev:worker

# Terminal 3 — Frontend (http://localhost:5173)
cd rail-genie/frontend
npm run dev
```

*(Note: `frontend/vite.config.ts` proxies `/api` and `/mcp` to `http://localhost:4000`. Set `PORT=4000` in `backend/.env` or point `VITE_API_BASE_URL` accordingly.)*

---

## Testing & AI Evals

```powershell
cd rail-genie/backend

# Unit + MCP integration tests
npm test

# Postgres concurrency & chaos suite (requires dedicated test DB URL)
$env:TEST_DATABASE_URL="postgresql://..."
npm run test:concurrency

# Bedrock AI Eval Harness (32 intents, writes JSON + Markdown to tests/evals/reports/)
npm run evals
```

---

## Connecting External MCP Clients (Claude.ai, Cursor, MCP Inspector)

1. Sign in to the Rail Genie web UI and click **MCP** in the navbar.
2. Create a Personal Access Token (`rg_pat_...`) and copy it once.
3. Add to Cursor / Claude Desktop MCP config:

```json
{
  "mcpServers": {
    "rail-genie": {
      "url": "https://YOUR_BACKEND_DOMAIN/mcp",
      "headers": {
        "Authorization": "Bearer rg_pat_YOUR_TOKEN"
      }
    }
  }
}
```

4. Or inspect manually with MCP Inspector:
```powershell
npx @modelcontextprotocol/inspector --transport http --server-url http://localhost:4000/mcp --header "Authorization: Bearer rg_pat_YOUR_TOKEN"
```

---

## Deployment (Neon + Render + Vercel)

1. **Neon PostgreSQL**:
   - Create a Postgres database and copy both **pooled** (`DATABASE_URL`) and **direct** (`DIRECT_DATABASE_URL`) URLs.
   - Run `npm run db:migrate:deploy` and `npm run db:seed` using `DIRECT_DATABASE_URL`.
2. **Render (Backend Web Service + Background Worker)**:
   - **Web Service**: root `rail-genie/backend`, build `npm install && npm run db:generate && npm run build`, start `npm start`.
   - **Background Worker**: root `rail-genie/backend`, same build command, start `npm run start:worker`.
   - Set production secrets (`NODE_ENV=production`, `ALLOW_SANDBOX_PAYMENT=false`, `ENABLE_EVAL_TOKEN_ROUTE=false`, `PAYMENT_GATEWAY=razorpay`, `ALLOWED_ORIGINS`, `ALLOWED_HOSTS`, `FRONTEND_URL`, Razorpay & Bedrock env vars).
   - Register Razorpay webhook pointing to `https://YOUR_RENDER_URL/api/payments/webhooks/razorpay`.
3. **Vercel (Frontend)**:
   - Root directory `rail-genie/frontend`, build `npm run build`, output `dist`.
   - Set `VITE_API_BASE_URL=https://YOUR_RENDER_URL/api` and `VITE_RAZORPAY_KEY_ID`.
   - Add SPA fallback rewrite (`/* -> /index.html`).
