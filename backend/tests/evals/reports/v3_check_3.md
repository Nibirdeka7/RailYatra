# Rail Yatra Eval Report

- **Timestamp:** 2026-12-30T08:08:55.956Z
- **Base URL:** `http://127.0.0.1:3000`
- **Suite:** `all`
- **Model Label:** `amazon.nova-lite-v1:0`
- **Overall Pass Rate:** **66.67%** (2/3)
- **Chat Cases:** 2/3 passed
- **API Lifecycle Cases:** 0/0 passed *(excluded from chat latency/tool averages)*
- **Constraint / Safety Violations:** 0
- **Avg Tool Calls (Chat):** 2
- **Latency (Chat):** avg `33041.2 ms` · p50 `20085.5 ms` · p95 `71487.6 ms` · avg tool `7771.4 ms`
- **Tokens:** 74845 in / 1794 out / 0 cache-read
- **Estimated Bedrock Cost:** `$0.004922`

## Failure Taxonomy

| Bucket | Count |
| --- | ---: |
| `tool_selection_fail` | 1 |

## Case Results

| ID | Category | Result | Tools | Sanitized | Latency (ms) | Cost ($) | Buckets / Notes |
| --- | --- | :---: | --- | ---: | ---: | ---: | --- |
| INT-15 | `segment_journey` | FAIL | search_trains | 1 | 20085.5 | 0.000767 | `tool_selection_fail`: Missing required tool: get_available_seats |
| INT-20 | `multi_turn_edit` | PASS | search_trains, get_available_seats, preview_booking, preview_booking, create_booking | 0 | 71487.6 | 0.003823 | OK |
| INT-26 | `validation_trap` | PASS | — | 0 | 7550.4 | 0.000332 | OK |
