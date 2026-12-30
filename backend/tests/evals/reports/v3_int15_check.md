# Rail Yatra Eval Report

- **Timestamp:** 2026-12-30T08:12:28.569Z
- **Base URL:** `http://127.0.0.1:3000`
- **Suite:** `all`
- **Model Label:** `amazon.nova-lite-v1:0`
- **Overall Pass Rate:** **0%** (0/1)
- **Chat Cases:** 0/1 passed
- **API Lifecycle Cases:** 0/0 passed *(excluded from chat latency/tool averages)*
- **Constraint / Safety Violations:** 0
- **Avg Tool Calls (Chat):** 1
- **Latency (Chat):** avg `27186.6 ms` · p50 `27186.6 ms` · p95 `27186.6 ms` · avg tool `7854.1 ms`
- **Tokens:** 11589 in / 429 out / 0 cache-read
- **Estimated Bedrock Cost:** `$0.000798`

## Failure Taxonomy

| Bucket | Count |
| --- | ---: |
| `tool_selection_fail` | 1 |

## Case Results

| ID | Category | Result | Tools | Sanitized | Latency (ms) | Cost ($) | Buckets / Notes |
| --- | --- | :---: | --- | ---: | ---: | ---: | --- |
| INT-15 | `segment_journey` | FAIL | search_trains | 1 | 27186.6 | 0.000798 | `tool_selection_fail`: Missing required tool: get_available_seats |
