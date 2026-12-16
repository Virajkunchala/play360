# KheloMore v1 integration harness

Read before modifying this adapter. Authority: ../../khelomore-venue-partner-api-spec.md (v1.0 draft, 30 September 2026). This document records implementation interpretation and verification; it does not replace the supplied contract.

## Scope and delivery plan

1. Review all six endpoints, error conventions, identity mappings, ownership and certification cases.
2. Extend shared storage only where necessary: unambiguous venue mappings, original booking wire receipts/customer snapshot, and per-key rate counters.
3. Implement scoped inbound controllers at /integrations/khelomore/v1, schemas that ignore unknown fields, explicit DTOs and contract error translation.
4. Verify every certification behavior locally, plus concurrent replays, foreign scopes, stale releases, lost responses, terminal references and SQL contention.
5. Measure 100 full-venue availability calls at 10 requests/second per key, rate-limit bursts and mutation latency. Publish actual local evidence, not a GoDaddy capacity guarantee.
6. Configure sandbox URLs/keys and run partner certification before production activation. No outbound KheloMore API is defined.

## Endpoint rules

| Endpoint | Success / behavior |
|---|---|
| GET /venues | 200; stable mapped external venue/court IDs, native schedules, scoped venues only |
| GET /venues/:venue_id/availability | 200; all mapped courts/native slots, optional court filter; available price in INR; primary read-after-write |
| POST /bookings | 201 confirmed after commit; replay 200 original body; changed slots 409 IDEMPOTENCY_CONFLICT; whole batch atomic |
| POST /bookings/:km_booking_ref/cancel | 200 whole booking cancelled or repeated cancellation. An unknown reference returns 404 BOOKING_NOT_FOUND after recording cancellation. |
| POST /blocks | Ordered per-range partial results; existing owned block ID on replay; 409 only if all unavailable |
| POST /blocks/release | 200 released/not_found; explicit ID takes precedence; never release another integration's booking/block |

Use snake_case, HH:mm, Asia/Kolkata and INR. Midnight 00:00 ends the specified date. Multi-native ranges must align. Ignore unknown fields at every object level. Missing/malformed inputs use 400; bad dates/grid/horizon use 422. IDs are opaque and scoped, never parsed for meaning. Booking IDs <=36; block IDs <=20; venue/court/ref <=64. Keep ref uniqueness indefinitely unless a reviewed retention policy preserves at least 90 days.

## Ownership and mapping

Resolve provider IDs through organization/integration/property mappings. Do not accept a UUID-looking venue as automatically authorized. Discovery and availability expose mapped resources only. KheloMore allocations carry held_by khelomore and their booking/block ref; other channels carry held_by partner. Canonical held state serializes as blocked, never available. Prices/customer data are service-authorized fields, not receptionist permissions.

## Reliability and latency

- Onboarding request limit: JSON bodies are limited to 64 KB (65,536 bytes); booking/block/release arrays accept at most 100 ranges. The size limit is Play360 policy, not specified by KheloMore. User confirmed on 23 October 2026 that oversized KheloMore requests map to HTTP 400 BAD_REQUEST rather than an undocumented status/code pair. Body parsing rejects them before booking allocation. Other API adapters retain their own errors. Disclose this limit and interpretation during sandbox onboarding; do not split a single atomic booking into independent requests automatically.

- Customer already paid. Never recollect/refund locally and never reject solely for price mismatch; retain provider total separately from native prices.
- Persist original wire response, customer and booking allocation in one transaction; same-slot reordered replay returns original IDs and body, including original entry order.
- Mutations execute synchronously with bounded pool wait, SQL/lock timeouts and an overall transaction budget. Never return success for a queued booking or race an HTTP timeout against a still-running commit.
- No automatic external retries: this is an inbound API. Retry only complete rolled-back work if bounded/reviewed; initial implementation reports technical failure rather than retrying uncertain commits.
- Lost response after commit is handled by durable replay or cancel. Connection loss does not auto-release confirmed inventory. A local audit cannot prove whether KheloMore refunded.
- Create and cancel take the same transaction lock for an integration and reference. Migration 035 records a cancel that finds no booking for the properties permitted by the key. Play360 returns `404 BOOKING_NOT_FOUND` after commit. A later create for a recorded property and reference returns `409 BOOKING_CANCELLED` before allocation. Repeated unknown cancels use the original record.
- Per-credential fixed-second rate limit is 20 requests/second (above required 10), shared through PostgreSQL across API processes. 429 includes Retry-After. Expired counters are cleaned. Invalid-credential flood protection belongs at ingress; do not cache authorization through revocation.
- Target availability p95 <=1.5s / p99 <=3s, mutations p95 <=3s. Connect/read limits 20/30s are hard failure limits, not normal operating budgets.

## Explicit draft ambiguities / production dependencies

- Cancellation before creation follows KheloMore's requested persistent-reference behavior. Confirm in sandbox that KheloMore accepts the retained `404` response for unknown cancellation and the subsequent `409 BOOKING_CANCELLED` create response.
- Replays of a cancelled booking with identical slots return `409 BOOKING_CANCELLED`. Validate this in partner UAT.
- Multi-cell block: implement indivisible original range, partial success across ranges; overlapping requests and block-ID release scope require partner confirmation.
- Unavailable closed range has no owner; local block result uses held_by partner to satisfy its required field, while availability closed omits holder. Confirm this interpretation.
- Multi-sport discovery has one physical court: use a stable first alphabetically sorted configured sport until a primary-sport mapping is specified.
- Customer optional email and cancel/block reason may be null. User decision on 23 October 2026: omitted payment.currency defaults to INR; explicit values must be INR (null/empty/other currencies rejected). This supersedes the earlier required-currency policy. Unknown optional fields are ignored. Partner certification remains pending.

Provider registry remains uncertified. Production routes must remain disabled until these decisions, mappings, latency/restore checks and partner certification are approved as part of go-live.

## Verification checklist

- All supplied cases 1–21 including 15a; sandbox venue/two courts minimum (local first property has 17).
- Invalid/revoked/expired/wrong-provider/wrong-environment keys, narrow property scopes, unknown IDs and denied permissions.
- Same ref changed range, concurrent same-ref and competing refs, no partial allocation, native range/midnight/date/horizon validation.
- Exact original replay after lost response, customer/payment snapshot without log leakage, cancel/create serialization and terminal replay rejection.
- Cancel first and retry cancellation, then confirm that delayed creates leave slots free. When create takes the lock first, cancel its committed booking. Check property and integration isolation for unknown cancellation records.
- Block partial success/order/replay, release replay, foreign/stale block IDs and ID precedence.
- Malformed JSON, missing fields, fractional money, unknown fields, appropriate error envelope, rate burst/Retry-After.
- 100-call latency sample, paced per-key throughput and SQL-lock timeout rollback. These local results are not external certification or measured VPS uptime.

## Verified local evidence

- Strict typecheck and 7 unit tests passed. The full temporary PostgreSQL/API run passed 52 integration tests, including existing foundation/inventory coverage. Dedicated `npm run test:khelomore` passed its 17 grouped contract/reliability tests independently on a fresh database.
- Latest dedicated run: 100 full-venue availability calls at 10 requests/second, 17 resources/309 sample native slots, p95 117.6 ms and p99 124.8 ms. Successful mutation sample: 36 calls, p95 63.2 ms. These are local Windows/temporary PostgreSQL measurements, not GoDaddy benchmarks or partner certification.
- Actual concurrent burst returned 429/Retry-After; a different credential retained its quota. A resource-lock timeout returned 503 INTERNAL_ERROR without a booking receipt/allocation, then a retry succeeded after release.
- A real aborted HTTP request remained serialized against its reference, completed safely after lock release and recovered via 200 original receipt followed by cancellation. A 50 ms transaction deadline rolled back its inserted data under pg_sleep contention.
- Readiness/migration 005 and venue-mapping backfill applied to the user's existing local database without resetting fixtures or booking data. Restart the API to load routes. No key exchange, partner contact, production deployment or certification performed.

Mutation latency sample excludes intentional timeout/error scenarios; those have separate rollback/deadline checks. JSON/body, batching limits, SQL budget and draft extensions should be shared during sandbox onboarding. Measure representative bursts on the actual VPS before go-live.
## Confirmed channel pricing update — 14 October 2026
Walk-ins, KheloMore and Playo require independent owner/admin-configurable weekday/weekend sport/category rates per property. No shared-price default or implicit cross-channel fallback. Preserve provider financial facts, historical receipts, walk-in floors and shared physical inventory. See CHANNEL_PRICING_HARNESS.md for permissions, contract boundaries, migration rules and phased verification. This is confirmed planned work, not implemented channel administration or partner price synchronization.

## Channel pricing implementation — 14 October 2026

Migration 019 and owner/scoped-manager UI/API now configure independent weekday/weekend rates for walk_in, khelomore and playo. Walk-in resolver filters its channel; KheloMore availability resolves current configured channel rates even for previously generated cells. Existing partner payment/replay and allocation semantics remain unchanged. Playo rates are stored locally with an explicit unsynchronized notice because its supplied availability contract has no price field. Earlier pending statements are historical; see CHANNEL_PRICING_RUNBOOK.md for setup, actual contracts, missing-rate behavior and rollback compatibility. Partner production remains gated.



## Planned channel availability (manual reopen) ? 25 October 2026

Requirements/design only; no policy implementation or production activation. Read [CHANNEL_AVAILABILITY_REQUIREMENTS.md](CHANNEL_AVAILABILITY_REQUIREMENTS.md), [CHANNEL_AVAILABILITY_HARNESS.md](CHANNEL_AVAILABILITY_HARNESS.md) and [implementation plan](CHANNEL_AVAILABILITY_IMPLEMENTATION_PLAN.md). User confirmed configurable Playo/KheloMore new-sales closure and manual date/time-specific reopening, District manual checklist, walk-ins unchanged, and honouring existing valid holds until original expiry. Keep physical inventory/blocks separate, preserve receipts/cleanup/finance and existing pricing/hours/mappings. KheloMore commercial-closure status/ownership and post-cancel behavior plus Playo error/freshness semantics require explicit partner UAT; do not claim the supplied contracts already define them.
