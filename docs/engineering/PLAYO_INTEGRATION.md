# Playo v2 integration harness

Authority: supplied playo-api_integration and playo-postman-collection.json. Review both before changing wire behavior. This document records contract review, implementation plan and provisional local policies; it does not invent partner-approved production rules.

## Confirmed scope and contract review

Playo calls Play360-hosted APIs with `X-API-Key`. All seven endpoints use `/integrations/playo/v1`, which implements Playo's v2.0 specification.

| Endpoint | Contract |
|---|---|
| GET /availability?venue_id=...&sport_id=...&date=... | Sport-filtered courts, full native grid; booleans; HH:MM:SS |
| POST /order/create | Reserve all entries or none; orderIds mapping per entry |
| POST /order/confirm | External order IDs; all confirmed or none; bookingIds mapping |
| POST /order/cancel | Release holds and cancel associated confirmed bookings |
| POST /booking/create | Direct confirmed bookings, all or none; bookingIds mapping |
| POST /booking/cancel | Validate external booking + Playo order identity; all or none |
| POST /booking/map | Optional external booking -> Playo booking identity acknowledgement |

Use string requestStatus "1" / "0" and descriptive message. Do not copy KheloMore's error envelope. Order-create playoOrderId is string; direct-create is integer; response/cancel IDs are strings. Keep externalOrderId, externalBookingId, playoOrderId and playoBookingId distinct. IDs are opaque: resolve from scoped records, not prefixes supplied by clients.

endTime is optional in creation schemas. userName is required; contacts optional and may carry generic defaults 9999999999 / playo@playo.co. Store default-contact provenance; never treat defaults as verified identity. Preserve price, paidAtPlayo and optional clubDiscount separately. Cancellation price means refundable amount, not original price; refundAtPlayo is Playo's reported refund. Do not initiate a second customer refund or recollect marketplace-paid amounts.

For exclusive courts, ticketsAvailable=0 does not override available=true. Shared-capacity ticketing requires a separate inventory model and remains unsupported/disabled; reject numTickets rather than silently allocate one whole court.

## Follow-ups and local choices

User selected both documented flows: first property order mode, second test property direct mode. User accepted a five-minute hold and one native slot for omitted endTime **for local tests only**. These are integration configuration, not hardcoded first-property rules. Production stays disabled pending Playo agreement.

Questions for Playo onboarding:

1. Confirm production flow, payment chronology, hold duration, late confirmation and expired-order replay behavior.
2. Confirm timezone, INR/precision, midnight handling, missing endTime duration and nonzero seconds on a minute grid.
3. Confirm HTTP status/error/retry/rate policy and whether failure with requestStatus "0" must use HTTP 200 or non-2xx.
4. Confirm Playo order ID scope/bounds and mixed batches containing old and new entries; confirm cancellation after order cleanup and refund-change replays.
5. Confirm clubDiscount meaning, pricing ownership, amount discrepancies and primary sport/mapping changes.
6. Exchange sandbox/certification requirements, incident/timeout reconciliation procedure and technical contacts. No outbound status/refund API is defined by this contract.

Provisional local transport: success 200; failure uses meaningful 400/401/403/404/409/422/429/503 plus requestStatus "0". Times with seconds other than :00 are rejected to avoid rounding. IST/INR and midnight split follow the current shared backend. Direct numeric IDs must be safe nonnegative integers; unsafe values fail instead of rounding. Hold duration/settings are mandatory in sandbox; only local fixtures get the selected defaults. Rate target mirrors KheloMore provisionally, not a documented Playo SLA.

## Development plan and boundaries

1. Add scoped sport mappings, integration settings and per-entry external identities/refund receipts. Backfill local mappings without rewriting applied fixture receipts or production defaults.
2. Extend shared transactional hooks so order/direct creation, confirmation and cancellation commit identities/customer/financial snapshots with allocations. Never perform external HTTP inside these hooks.
3. Implement schemas, scoped authentication/rate guards, Playo error envelopes and flow-aware controllers. Cleanup/map routes remain usable when a property's flow changes.
4. Implement availability from the primary physical inventory. A shared multi-sport resource has one allocation domain regardless of sport filter.
5. Verify original IDs on replay, all-or-nothing batches, terminal references, ownership, conflicting remapping and deduplicated refund facts.
6. Test Playo versus KheloMore races, actual disconnected requests, SQL deadlines, expiry/confirm/cancel races, burst limits and full-calendar latency. Keep KheloMore regression checks passing.

Canonical transaction budget remains eight seconds, SQL/read/lock/pool waits bounded. No HTTP response timeout races a still-running commit. A lost response may conceal a committed reservation/booking: recover by durable replay and scoped cancel, not auto-release on socket close. Expired holds may be reclaimed; confirmed bookings are never expired as holds.

Creation idempotency compares physical slot ranges and flow under integration/entry ID; metadata is snapshotted once. Replay cannot refresh expiry or resurrect cancelled inventory. Mixed terminal/fresh batches fail atomically. Confirmation must return a stable external booking ID distinct from the external order ID. Order cleanup after confirmation cancels inventory without inventing a refund amount.

## Verification matrix

- All seven routes: exact keys/types/envelopes, optional fields, default contacts, unknown fields and malformed JSON.
- Configured flow mismatch, missing sandbox settings, unknown/foreign venue/sport/court, key revocation/environment/permissions and ID-only property access.
- Two-entry create/confirm/cancel: full success or full rollback; reordered repeats, changed ranges and unsafe integer IDs.
- Multi-native range, omitted endTime, midnight boundary, nonzero seconds, grid/horizon/inactive/closed validation.
- Held slots unavailable across sports/providers; confirm preserves allocation; expired/cancelled confirm fails; order cancel cleans confirmed bookings.
- Atomic external identity/customer/payment snapshots; optional map repeat/conflict, batch rollback and no inventory effect.
- Refund repeat does not duplicate events; changed refund fact conflicts; foreign/mismatched ID pairs fail.
- Parallel Playo/KheloMore allocation, same-ref retries, independent resources, lost response/disconnect and bounded rollback.
- 100 calendar reads at a stated local rate, mutation sample and rate-limit Retry-After. Local numbers do not certify actual GoDaddy uptime/capacity.

## Verified implementation evidence

- All seven routes implemented locally with scoped mappings, distinct order/booking identities, atomic refund/mapping hooks and shared inventory. Migration 006 applied to the running local database without resetting existing data; restart API to load routes.
- User-approved local settings were confirmed through the asynchronous follow-up: both flows, first property order mode, five-minute local hold and one-native-slot omitted-endTime derivation. No corresponding production agreement is assumed.
- Nine unit tests and 71 full PostgreSQL/API regression tests passed, including 19 Playo cases and all existing KheloMore/inventory checks. Dedicated Playo runner: npm run test:playo.
- Latest full run: 100 Playo calendar reads at 10 requests/second, availability p95 209.3 ms / p99 240.9 ms. Successful mutation sample: 45 calls, p95 78.1 ms. Targets are provisional local engineering targets; the supplied Playo contract provides no SLA.
- Tested actual client disconnect/replay, reference/cell lock contention, rollback of identities/allocations, cross-provider one-winner race, expired hold rejection, same-ref concurrency, mixed terminal retries, direct batch rollback, refund deduplication, mapping conflicts and narrow ID-only property access.
- Rate burst returns 429 with Retry-After and Playo failure envelope. Generic contact provenance and original amounts remain snapshotted. Actual GoDaddy measurements, partner certification, reviewed production defaults, ticketing and worker supervision remain outstanding.
## Confirmed channel pricing update — 14 October 2026
Walk-ins, KheloMore and Playo require independent owner/admin-configurable weekday/weekend sport/category rates per property. No shared-price default or implicit cross-channel fallback. Preserve provider financial facts, historical receipts, walk-in floors and shared physical inventory. See CHANNEL_PRICING_HARNESS.md for permissions, contract boundaries, migration rules and phased verification. This is confirmed planned work, not implemented channel administration or partner price synchronization.

## Channel pricing implementation — 14 October 2026

Migration 019 and owner/scoped-manager UI/API now configure independent weekday/weekend rates for walk_in, khelomore and playo. Walk-in resolver filters its channel; KheloMore availability resolves current configured channel rates even for previously generated cells. Existing partner payment/replay and allocation semantics remain unchanged. Playo rates are stored locally with an explicit unsynchronized notice because its supplied availability contract has no price field. Earlier pending statements are historical; see CHANNEL_PRICING_RUNBOOK.md for setup, actual contracts, missing-rate behavior and rollback compatibility. Partner production remains gated.



## Planned channel availability (manual reopen) ? 25 October 2026

Requirements/design only; no policy implementation or production activation. Read [CHANNEL_AVAILABILITY_REQUIREMENTS.md](CHANNEL_AVAILABILITY_REQUIREMENTS.md), [CHANNEL_AVAILABILITY_HARNESS.md](CHANNEL_AVAILABILITY_HARNESS.md) and [implementation plan](CHANNEL_AVAILABILITY_IMPLEMENTATION_PLAN.md). User confirmed configurable Playo/KheloMore new-sales closure and manual date/time-specific reopening, District manual checklist, walk-ins unchanged, and honouring existing valid holds until original expiry. Keep physical inventory/blocks separate, preserve receipts/cleanup/finance and existing pricing/hours/mappings. KheloMore commercial-closure status/ownership and post-cancel behavior plus Playo error/freshness semantics require explicit partner UAT; do not claim the supplied contracts already define them.
