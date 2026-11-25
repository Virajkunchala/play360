# Mixed-partner booking concurrency evidence

Run: 2026-10-25T09:13:16.520Z

Isolated local HTTP API and real PostgreSQL; synthetic partner clients; not partner UAT or VPS capacity certification.

Clients call Play360 locally using synthetic scoped keys. Existing development bookings are untouched. Each round sends distinct references for one randomly selected court/hour, split equally between partners. Playo order/create creates a reservation hold, not a confirmed booking; KheloMore creates a confirmed booking. Both compete for the same physical allocation.

| Round | Concurrent requests | Winner | Slot conflicts (409) | Capacity rejection (429) | All-response p95 | Burst elapsed |
|---|---:|---|---:|---:|---:|---:|
| 1 | 10 | playo | 9 | 0 | 339.37 ms | 347.52 ms |
| 2 | 20 | playo | 15 | 4 | 244.18 ms | 251.25 ms |
| 3 | 20 | khelomore | 15 | 4 | 125.26 ms | 131.64 ms |

All three rounds passed: exactly one active allocation and owning operation per contested slot. Each winner received ten concurrent identical retries: all returned HTTP 200 with the original response/IDs, without new allocations. Cleanup through the partner cancellation API left zero active allocations in every round.

Retry p95 by round: 76.89 ms, 75.76 ms, 256.79 ms.

The API-key guard caps concurrent authentication at 16 per process; each 20-request burst produced four HTTP 429 responses before allocation. This is admission control, not a slot conflict or a booking success. The guard specifies Retry-After: 1. This run did not separately assert that response header. No limit was increased for this test.

Latency measures client HTTP send through JSON response consumption. p95 includes successes, conflicts and fast rejections; these small burst samples do not measure sustained requests/second or establish production/VPS capacity. Winners were two Playo holds and one KheloMore confirmed booking. No timeouts, unexpected status codes or double allocations occurred in the passing run.

Reproduce:

```powershell
npm run build
node dist/scripts/test-local.js --suite=partner-concurrency
```

Test: [partner-concurrency.test.ts](../../tests/integration/partner-concurrency.test.ts). Detailed sanitized per-request local evidence: `.local/concurrency-evidence/latest.json` (overwritten by the next run). Temporary test PostgreSQL was stopped afterward.

Initial diagnostic run: the ten-request round passed; twenty-request assertions expected all losers to be 409 and failed because four were correctly rejected with 429. Assertions were corrected to distinguish bounded admission from allocation conflicts; the final three-round run passed.
