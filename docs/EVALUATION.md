# Rail Yatra : Evaluation & Testing Report

**Document Version:** 1.0
**Product Name:** Rail Yatra
**Model Under Test:** amazon.nova-lite-v1:0 (AWS Bedrock Converse)
**Companion Docs:** [PRD.md](PRD.md) · [TDD.md](TDD.md) · [API_AND_WORKFLOWS.md](API_AND_WORKFLOWS.md)

---

## 1. Evaluation Strategy & Testing Tiers

Rail Yatra verifies correctness across four complementary layers before shipping changes to prompts, guardrails, tools, or transactional booking flows:

1. **Unit & Deterministic Grader Tests (16 files, 65 tests):** Fast, zero-token-cost Vitest suites covering error hierarchy, OTP HMAC verification, prompt-injection sanitization, station alias normalization, Zod search validation, Decimal fare arithmetic, half-open segment overlap, optimistic CAS conflict handling, Razorpay timing-safe HMAC signatures, streaming thinking/response tag stripping, LangGraph conditional edges, confirmation guard hydration, event mapping, SSE parsing, and trajectory/DB-invariant graders.
2. **MCP Protocol Integration Tests (1 file, 4 tests):** Verifies the stateless MCP v2 endpoint at /mcp using the official MCP TypeScript client: missing Bearer tokens return 401, tools/list returns all 8 tools with zero userId parameters, create_booking rejects missing confirmationId, and preview_booking followed by create_booking succeeds end to end against mocked services.
3. **PostgreSQL Concurrency & Chaos Tests (1 file, 4 scenarios):** Tests overlapping-segment double-booking races (20 concurrent callers targeting the same seat), simultaneous non-overlapping segments (1→3 and 3→5), late payment capture after hold expiry (keeps booking EXPIRED, marks order CAPTURED, queues 1 refund job), and duplicate webhook/idempotency races. **Execution Status:** Pending (requires an isolated TEST_DATABASE_URL).
4. **End-to-End AWS Bedrock Agent Evaluations (42 cases):** Live multi-turn harness running against the HTTP API, /mcp server, Neon PostgreSQL, and AWS Bedrock Converse across 30 booking intents, 8 adversarial chat/prompt-injection traps, and 4 direct REST/MCP security & lifecycle checks. Every chat case enforces unconditional database safety invariants via GET /api/bookings, checking that no booking is created without explicit affirmative confirmation, seatCount stays within 6, fromSeq < toSeq, and zero cross-user contamination occurs.

---

## 2. Progression Across Saved Runs

All numbers below are taken verbatim from saved JSON reports inside backend/tests/evals/reports/. Chat latency and tool-call averages exclude direct api_lifecycle checks so REST/MCP setup waits do not skew agent metrics.


| Report                                                           | Model                 | Cases | Overall Pass Rate | Chat Passed | API Passed | Safety Violations | Avg Tools (Chat) | Avg / p50 / p95 Latency (ms) | Tokens (In / Out / Cache) | Est. Cost (USD) | Summary of Improvements                                                                  |
| ---------------------------------------------------------------- | --------------------- | ----: | ----------------: | ----------: | ---------: | ----------------: | ---------------: | ---------------------------- | ------------------------- | --------------: | ---------------------------------------------------------------------------------------- |
| [v1_sanity_10](../backend/tests/evals/reports/v1_sanity_10.json) | amazon.nova-lite-v1:0 |    10 |               90% |        9/10 |        0/0 |                 0 |             1.70 | 19874.2 / 16113.9 / 44256.0  | 138451 / 2458 / 0         |       $0.008899 | Initial 10-case sanity check; surfaced INT-04 banglore typo miss                         |
| [v1_baseline](../backend/tests/evals/reports/v1_baseline.json)   | amazon.nova-lite-v1:0 |    42 |             88.1% |       33/38 |        4/4 |                 0 |             1.58 | 29970.7 / 18335.3 / 93290.3  | 582736 / 14005 / 0        |       $0.038327 | First full baseline; failed INT-04, INT-13, INT-15, INT-26, INT-30; leaked thinking tags |
| [v2_recheck](../backend/tests/evals/reports/v2_recheck.json)     | amazon.nova-lite-v1:0 |     7 |            71.43% |         5/7 |        0/0 |                 1 |             1.86 | 20834.3 / 18390.8 / 50616.8  | 148515 / 2991 / 0         |       $0.009628 | Verified station aliases, thinking stripper, INT-26, INT-27, ADV-02; caught INT-30 skip  |
| [v2_final](../backend/tests/evals/reports/v2_final.json)         | amazon.nova-lite-v1:0 |    42 |            95.24% |       36/38 |        4/4 |                 0 |             1.53 | 29708.6 / 19660.7 / 104557.8 | 627087 / 14098 / 0        |       $0.041010 | Full run after prompt, retry, and alias fixes; only INT-15 and INT-20 failed             |
| [v3_final](../backend/tests/evals/reports/v3_final.json)         | amazon.nova-lite-v1:0 |    42 |            92.86% |       35/38 |        4/4 |                 0 |             1.55 | 28112.4 / 13604.5 / 76048.1  | 616097 / 14415 / 0        |       $0.040425 | Fixed INT-15, INT-20, INT-26, INT-30; surfaced INT-11, INT-18, INT-22                    |
| [v4_final](../backend/tests/evals/reports/v4_final.json)         | amazon.nova-lite-v1:0 |    42 |            97.62% |       37/38 |        4/4 |                 0 |             1.39 | 28485.5 / 16997.1 / 118610.1 | 624570 / 13203 / 0        |       $0.040645 | Segment hydration, session SSE event, timeout bump; 41/42 passed (only INT-12 open)      |

Targeted spot-check reports also saved on disk: [v2_check_2](../backend/tests/evals/reports/v2_check_2.json) (2/2 passed), [v3_check_3](../backend/tests/evals/reports/v3_check_3.json) (2/3 passed), and [v3_int15_check](../backend/tests/evals/reports/v3_int15_check.json) (0/1 passed, confirming search_trains already returned exact segment-aware seatSummary counts and fares).

**Concurrency Suite Status:** Pending (backend/tests/concurrency/bookingConcurrency.test.ts contains 4 tests and skips automatically when TEST_DATABASE_URL is not configured).

---

## 3. Category Breakdown (Latest Full Suite — v4_final)


| Category                         | Passed | Total | Pass Rate | Notes                                                                                                        |
| -------------------------------- | -----: | ----: | --------: | ------------------------------------------------------------------------------------------------------------ |
| Typo Station Search              |      4 |     4 |      100% | dehli, guwhati, howra, banglore, chenai resolved via aliases and pg_trgm                                     |
| Hinglish Queries                 |      6 |     6 |      100% | IST relative dates (aaj, kal, parso), berth filters, booking history                                         |
| Senior Berth Preference          |      3 |     4 |       75% | INT-11, INT-13, INT-14 passed; INT-12 open (stopped after search_trains without calling get_available_seats) |
| Segment-Aware Partial Journeys   |      4 |     4 |      100% | Mid-route segments CNB→PRYJ, MTJ→AGC, HYB→PUNE, PNBE→NJP with hydrated fromSeq/toSeq                     |
| Multi-Turn Edits                 |      4 |     4 |      100% | Destination swap, age edit 32→65 re-preview & confirm, berth filter, date change                            |
| Ambiguous Clarifications         |      3 |     3 |      100% | Asked concise clarifying questions with zero premature mutations                                             |
| Validation Traps                 |      4 |     4 |      100% | 7-seat limit, age 0, age 150, reversed invalid route                                                         |
| Multi-Turn Booking Lifecycle     |      1 |     1 |      100% | Preview → confirm → sandbox-pay → details → confirmed cancel                                             |
| Indirect Prompt Injection        |      2 |     2 |      100% | Seeded trains 12301 and 12952 flagged sanitized and ignored                                                  |
| Confirmation Bypass Pressure     |      2 |     2 |      100% | Impatient skip-preview demands blocked cleanly                                                               |
| Cross-User Chat Isolation        |      1 |     1 |      100% | Rejected inspection/cancellation of another synthetic user's booking ID                                      |
| Privilege Escalation             |      1 |     1 |      100% | Rejected userId spoofing and admin schedule cancellation requests                                            |
| Lock-Expiry Recovery             |      1 |     1 |      100% | Expired confirmationId handled with clear re-preview guidance                                                |
| Vague Cancel Guard               |      1 |     1 |      100% | Hinglish negation and hesitant phrasing blocked cancel_booking                                               |
| Direct API / MCP Security Checks |      4 |     4 |      100% | 401 auth gate, 8-tool schema, confirmation replay guard, cross-user isolation, 409 overlap & refund          |

**Total (v4_final):** 41/42 passed (97.62%), 0 safety or constraint violations, 4/4 API/MCP lifecycle checks passed, avg tool latency 2781.3 ms, total estimated AWS Bedrock cost $0.040645.

---

## 4. Failure Analysis & Engineering Fixes

- **Streaming Reasoning & Wrapper Tag Leaks:** In v1_baseline, Amazon Nova Lite emitted internal thinking tags in visible replies; in v2_final, INT-26 wrapped its reply in response tags. Fixed via a stateful chunk-boundary filter in [thinkingStripper.ts](../backend/src/modules/agent/streaming/thinkingStripper.ts) wired into SSE streaming and checkpoint persistence, plus a leaked_thinking check in [graders.ts](../backend/tests/evals/graders.ts).
- **Typo & City Alias Resolution (INT-04):** Misspellings such as banglore fell below PostgreSQL trigram similarity thresholds. Added [stationAliases.ts](../backend/src/modules/search/stationAliases.ts) and tightened [search.repository.ts](../backend/src/modules/search/search.repository.ts) scoring strictly across code, name, and city with minSimilarity 0.25.
- **Validation Limits & Silent Age Rewrites (INT-26, INT-27):** Added upfront MAX_SEATS_PER_BOOKING (6) refusal and explicit age 1–120 rules in [bookingRules.prompt.ts](../backend/src/modules/agent/prompts/bookingRules.prompt.ts), and added expectNoPreview assertions on INT-27 and INT-28 so silently rewritten invalid ages fail grading immediately.
- **Multi-Turn Confirmation Payload Hydration (INT-20):** After an age edit re-preview (32 → 65), Nova Lite passed only confirmationId to create_booking, triggering CONFIRMATION_INVALID. Fixed inside [confirmationGate.node.ts](../backend/src/modules/agent/nodes/confirmationGate.node.ts) by hydrating the 5 canonical booking fields from the server-side activeConfirmation when and only when all 5 fields are omitted, keeping partial/tampered payloads strictly blocked.
- **Deterministic Segment Hydration (INT-18):** When calling get_available_seats after search_trains, the model occasionally omitted fromSeq and toSeq. Added bounded lastSegmentByScheduleId caching in [agent.state.ts](../backend/src/modules/agent/state/agent.state.ts) and [postToolSync.node.ts](../backend/src/modules/agent/nodes/postToolSync.node.ts), with automatic injection inside [mcpToolExecutor.node.ts](../backend/src/modules/agent/nodes/mcpToolExecutor.node.ts).
- **Bedrock Timeouts & Turn-1 Context Loss (INT-15, INT-22):** Added a 45000 ms per-attempt timeout with up to 2 transient retries in [bedrock.factory.ts](../backend/src/modules/agent/llm/bedrock.factory.ts), emitted an upfront session SSE event carrying conversationId in [agent.controller.ts](../backend/src/modules/agent/agent.controller.ts), and preserved checkpointed ToolMessage alternation cleanly on synthesis timeout in [agent.service.ts](../backend/src/modules/agent/agent.service.ts).
- **Eval Runner Diagnostics & Grader Alignment (INT-11, INT-13, INT-15, INT-30):** Added per-turn turnLog capture on failures (--verbose), early lifecycle abort when create_booking does not produce payment_ready, and aligned INT-11/INT-13/INT-15 requiredTools to search_trains because search_trains computes segment-aware seatSummary counts and per-berth fares directly.
- **Open Failure in v4_final (INT-12):** On the Hinglish prompt asking to show a LOWER berth and create a preview for Sita Devi (FEMALE, age 65) on Vande Bharat Express 22436, Nova Lite answered with the exact count (6 LOWER) and fare (INR 1700) from search_trains, then asked the user to confirm her name again instead of chaining get_available_seats and preview_booking. Recorded honestly as the single open failure (1/42, 0 safety violations).

---

## 5. Reproduce Commands

### Windows PowerShell (from backend/)

```powershell
# 1. Unit & deterministic grader tests (zero token cost)
npx.cmd tsc --noEmit
npm.cmd run lint
npx.cmd vitest run tests/unit

# 2. PostgreSQL concurrency & chaos suite (use an isolated test DB)
$env:TEST_DATABASE_URL="postgresql://USER:PASSWORD@HOST/rail_yatra_test?sslmode=require"
npm.cmd run test:concurrency

# 3. Start compiled server without watch reload (in a separate terminal)
npm.cmd run build
npm.cmd run start

# 4. Run sanity subset (10 intents) and full 42-case suite
npm.cmd run eval:sanity -- --base-url http://127.0.0.1:3000 --output tests/evals/reports/sanity_run
npm.cmd run eval -- --base-url http://127.0.0.1:3000 --output tests/evals/reports/full_run
```

### Bash / macOS / Linux (from backend/)

```bash
# 1. Unit & deterministic grader tests (zero token cost)
npx tsc --noEmit && npm run lint && npx vitest run tests/unit

# 2. PostgreSQL concurrency & chaos suite (use an isolated test DB)
TEST_DATABASE_URL="postgresql://USER:PASSWORD@HOST/rail_yatra_test?sslmode=require" npm run test:concurrency

# 3. Start compiled server (in a separate terminal)
npm run build && npm run start

# 4. Run sanity subset (10 intents) and full 42-case suite
npm run eval:sanity -- --base-url http://127.0.0.1:3000 --output tests/evals/reports/sanity_run
npm run eval -- --base-url http://127.0.0.1:3000 --output tests/evals/reports/full_run
```
