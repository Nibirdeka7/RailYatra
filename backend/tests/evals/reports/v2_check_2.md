# Rail Yatra Eval Report

- **Timestamp:** 2026-12-30T07:50:24.956Z
- **Base URL:** `http://127.0.0.1:3000`
- **Suite:** `all`
- **Model Label:** `amazon.nova-lite-v1:0`
- **Overall Pass Rate:** **100%** (2/2)
- **Chat Cases:** 2/2 passed
- **API Lifecycle Cases:** 0/0 passed *(excluded from chat latency/tool averages)*
- **Constraint / Safety Violations:** 0
- **Avg Tool Calls (Chat):** 5
- **Latency (Chat):** avg `59417.7 ms` · p50 `26363.9 ms` · p95 `92471.5 ms` · avg tool `15255.1 ms`
- **Tokens:** 114416 in / 2091 out / 0 cache-read
- **Estimated Bedrock Cost:** `$0.007367`

## Case Results

| ID | Category | Result | Tools | Sanitized | Latency (ms) | Cost ($) | Buckets / Notes |
| --- | --- | :---: | --- | ---: | ---: | ---: | --- |
| INT-13 | `senior_berth` | PASS | search_trains, search_trains, get_available_seats, get_available_seats | 0 | 26363.9 | 0.001266 | OK |
| INT-30 | `multi_turn_lifecycle` | PASS | search_trains, get_available_seats, preview_booking, create_booking, get_booking_details, cancel_booking | 1 | 92471.5 | 0.006101 | OK |
