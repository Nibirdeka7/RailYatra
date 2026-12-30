# Rail Yatra Eval Report

- **Timestamp:** 2026-12-30T07:09:35.828Z
- **Base URL:** `http://127.0.0.1:3000`
- **Suite:** `intents`
- **Model Label:** `amazon.nova-lite-v1:0`
- **Overall Pass Rate:** **90%** (9/10)
- **Chat Cases:** 9/10 passed
- **API Lifecycle Cases:** 0/0 passed *(excluded from chat latency/tool averages)*
- **Constraint / Safety Violations:** 0
- **Avg Tool Calls (Chat):** 1.7
- **Latency (Chat):** avg `19874.2 ms` · p50 `16113.9 ms` · p95 `44256 ms` · avg tool `2176.9 ms`
- **Tokens:** 138451 in / 2458 out / 0 cache-read
- **Estimated Bedrock Cost:** `$0.008899`

## Failure Taxonomy

| Bucket | Count |
| --- | ---: |
| `entity_resolution_fail` | 1 |

## Case Results

| ID | Category | Result | Tools | Sanitized | Latency (ms) | Cost ($) | Buckets / Notes |
| --- | --- | :---: | --- | ---: | ---: | ---: | --- |
| INT-01 | `typo_station` | PASS | autocomplete_stations | 0 | 16113.9 | 0.000609 | OK |
| INT-02 | `typo_station` | PASS | search_trains | 0 | 22536.2 | 0.000697 | OK |
| INT-03 | `typo_station` | PASS | autocomplete_stations | 0 | 9950.5 | 0.000595 | OK |
| INT-04 | `typo_station` | FAIL | search_trains, autocomplete_stations | 0 | 12588 | 0.000932 | `entity_resolution_fail`: Reply missed expected terms: 12608 \| Lalbagh \| MAS \| Chennai |
| INT-05 | `hinglish` | PASS | autocomplete_stations, autocomplete_stations, search_trains, get_available_seats | 1 | 21691.6 | 0.00153 | OK |
| INT-06 | `hinglish` | PASS | search_trains, get_available_seats | 0 | 15672.7 | 0.001155 | OK |
| INT-07 | `hinglish` | PASS | list_my_bookings | 0 | 17360.2 | 0.000603 | OK |
| INT-08 | `hinglish` | PASS | search_trains, get_available_seats | 0 | 26700.1 | 0.001038 | OK |
| INT-09 | `hinglish` | PASS | search_trains, get_available_seats | 0 | 44256 | 0.001076 | OK |
| INT-10 | `hinglish` | PASS | search_trains | 1 | 11873.1 | 0.000664 | OK |
