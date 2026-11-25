# Play360: architecture, technical tasks, and phased implementation

Prepared: 10 October 2026. Refined: 11 October 2026. Status: proposed implementation baseline.

Latest staff slice: login/logout/current-user, scoped manager/receptionist provisioning, owner deactivation, opaque sessions and owner bootstrap are implemented; complete staff lifecycle remains pending. Membership pricing supersession: below-base membership transactions require owner approval and approved amount carries into same-customer/same-plan monthly renewals. Walk-in floors remain mandatory. See docs/engineering/STAFF_MEMBERSHIP_HARNESS.md and STAFF_AUTH_RUNBOOK.md; no membership approval endpoints are implemented yet.

Implementation update: foundation, shared inventory, six KheloMore v1 endpoints and seven Playo v2 endpoints are implemented and locally verified. Dedicated harnesses: docs/engineering/KHELOMORE_INTEGRATION.md and PLAYO_INTEGRATION.md. Both partners remain uncertified with production gated pending agreed edge semantics. Next are cross-provider hardening/certification, staff UI and GoDaddy deployment. Estimates remain planning references, not completion claims for entire backlog tasks.

## 1. Scope and evidence

Play360 is a configurable integration product, initially deployed for one sports property and later sold to additional properties. Playo and KheloMore are the first provider adapters. Property modules, operating policies, providers and inventory authority are configured through the same application. The refined product baseline is [PRODUCT_REQUIREMENTS.md](PRODUCT_REQUIREMENTS.md).

Use `organization -> property -> resource`; a venue in this plan means a property. One customer organization may own multiple properties. The first property has no existing booking software and will use Play360-managed inventory. Sports, resources, hours, grids and rates are editable configuration. Manual/walk-in booking supports authorized staff-entered prices. Offline workflows belong to the property and are enabled/configured independently.

Reviewed sources:

- `playo-api_integration`: supplied Playo v2.0 requirements and examples.
- `playo-postman-collection.json`: complete public Playo collection retrieved from the supplied Postman documentation. This supplies the order-create, confirm, and cancel schemas omitted from parts of the pasted attachment.
- `khelomore-venue-partner-api-spec.md`: supplied KheloMore v1.0 draft, dated 30 September 2026.
- [Playo public documentation](https://documenter.getpostman.com/view/18165392/2sBYAxRVMi).

The linked ChatGPT project could not be retrieved. Its conversation, product decisions, and attachments are not represented here unless present in these local files. This began as a greenfield proposal; the foundation implementation is now present as described in the implementation update above.

**Recommendation:** build a modular monolith with tenant/property configuration, an extensible provider adapter registry, an inventory backend interface, PostgreSQL and a background worker. For managed inventory, every enabled channel allocates through the shared transactional engine. For future external inventory mode, every write goes through one certified authoritative inventory connector. Periodic synchronization between independent writable systems cannot provide equivalent double-booking protection.

### Initial release scope

- One production property; organization/property isolation from the first release, verified using two test properties.
- Configurable catalog, sports, physical resources, module dependencies, settings and onboarding profiles.
- Exclusive-use courts, native slot grids, operating calendars, holidays, closures, and prices.
- Optional manual/offline bookings and staff blocks through a property-scoped authenticated console; disabled features enforced on the server.
- KheloMore discovery, availability, booking, cancellation, block, and release.
- Playo availability, order reservation/confirmation/cancellation, booking cancellation, and booking mapping.
- Playo direct booking behind a per-integration flow setting if the selected partner configuration needs it.
- Provider registry and per-property integration instances; enable only implemented and certified capabilities.
- Inventory backend interface with the managed backend implemented first; external connectors delivered against specific property APIs later.
- Versioned configuration, audit records, financial records of marketplace collection/refunds, monitoring, sandbox, and controlled pilot.

Shared-capacity ticketing, marketplace settlement automation, payment-gateway processing, a consumer app and partial cancellation within a KheloMore booking are outside initial scope. Customer membership sale/renewal is now initial-release development scope, optional per property and disabled until complete. Staff organization membership is a separate permissions concept. Playo ticketing needs a capacity model before enabling it. A multi-sport court remains one physical resource.

## 2. Requirements comparison

| Topic | Playo | KheloMore | Implementation consequence |
|---|---|---|---|
| Direction | Playo calls venue-hosted API | KheloMore calls venue-hosted API | Host two inbound partner interfaces |
| Authentication | `X-API-Key` | `X-Api-Key` | Header names are case-insensitive; credentials and scopes remain separate |
| Discovery | No discovery endpoint specified | `GET /v1/venues` | Playo mappings agreed during onboarding; KheloMore supports discovery |
| Availability | Venue + sport + date; boolean `available` | Venue + date; optional courts; four status values | Build one canonical view and serialize it differently |
| Time format | `HH:MM:SS`; timezone/overnight rules require agreement | `HH:mm`, IST, midnight end is `00:00` | Adapter-specific parsing and validation |
| Booking flow | Order flow or direct confirmed booking | Confirmed create after customer payment | Core supports holds and direct confirmation |
| Batch creation | All entries or none | All slots or none | Single inventory transaction per create/confirm batch |
| Cancellation | All listed booking entries or none | Entire `km_booking_ref` | Maintain entry and group identities |
| Order cleanup | `/order/cancel` also cancels associated confirmed bookings | No order flow | Explicit Playo cleanup transition |
| Administrative blocks | No separate block API specified | Partial block success; ownership-aware release | Internal blocks reflected in both availability adapters |
| Retry semantics | Must be agreed separately | Booking ref idempotency, at least 90 days | Persist external IDs and operation outcomes |
| Response envelope | String `requestStatus`: `"1"` / `"0"`; HTTP failures need agreement | HTTP status plus error object; exact `"confirmed"` success | Never reuse one partner's wire response for the other |
| Capacity | Courts and optional tickets | One booking per court slot in v1 | MVP uses exclusive capacity only |
| Customer information | Optional contacts; may contain Playo defaults | Required name/mobile; optional email | Do not treat default Playo contacts as verified customers |
| Money | Per-entry price, paid amount, discounts, cancellation refund fields | INR total paid; differences cannot reject booking | Store separate collection and refund facts |

KheloMore targets: availability p95 <= 1.5 seconds and p99 <= 3 seconds; mutations p95 <= 3 seconds; monthly uptime >= 99.5%; at least 10 requests/second per key; `429` includes `Retry-After`. Its connect/read timeouts are 20/30 seconds, not an acceptable normal response budget. Use the same internal latency targets for Playo provisionally until its requirements are agreed.

## 3. Architecture

```mermaid
flowchart TB
    P[Playo] --> E[HTTPS ingress and request limits]
    K[KheloMore] --> E
    N[Future API provider] --> E
    O[Property operations console] --> E
    E --> PA[Playo adapter]
    E --> KA[KheloMore adapter]
    E --> NA[Additional certified adapters]
    E --> OA[Internal operations API]
    PA --> S[Property scope, configuration and capabilities]
    KA --> S
    NA --> S
    OA --> S
    S --> B[Canonical operations and inventory backend router]
    B --> C[Managed inventory and booking engine]
    B -. Future connector .-> X[External property inventory authority]
    C --> DB[(PostgreSQL primary)]
    C --> OB[Transactional outbox in PostgreSQL]
    OB --> W[Background worker]
    W --> R[Expiry, operational reports, alerts]
    E --> M[Metrics, traces, masked logs]
    C --> M
```

### Boundaries

1. **Identity and access:** organizations, users, staff roles, partner credentials, venue scopes, revocation and rotation.
   General financial views/writes remain owner/property-manager access. Receptionists see applicable configured minimums, enter equal/higher walk-in and membership sale/renewal amounts and confirm walk-ins without approval. Historical finance/reports stay restricted. Active renewal extends from expiry; expired renewal starts from renewal date. Operators remain request-only. See PRODUCT_REQUIREMENTS.md and docs/engineering/STAFF_MEMBERSHIP_HARNESS.md.
2. **Venue catalog:** physical resources, sports associations, calendars, versioned grid configuration, channel mappings.
3. **Pricing:** day/time rates, dated overrides, tax-inclusive values, stored booking price snapshots.
   Marketplace requests supply collection amounts: Playo provides per-entry `price`/`paidAtPlayo`; KheloMore provides booking-total `payment.amount`. KheloMore additionally requires Play360 to send configured prices for available slots. Manual/walk-in bookings permit entered prices and audited overrides. The supplied APIs do not offer a general provider selling-price lookup/sync endpoint.
4. **Inventory:** native cells, live ownership, closures, holds, and serialized allocation.
5. **Orders and bookings:** state transitions, batch semantics, idempotency, cancellation, external identity mapping.
6. **Partner adapters:** field names, schemas, time formats, IDs, errors, and partner-specific behavior.
7. **Financial records:** marketplace collection, declared refundable amount, reported refund, discrepancy records. This is not a customer payment processor.
8. **Operations:** audit, outbox, expiry, incident workflows, dashboards, onboarding and integration switches.
9. **Product configuration:** organization defaults, property overrides, module dependencies, entitlements, validated configuration versions and onboarding.
10. **Inventory backend interface:** managed engine initially; certified external-property connectors later. Remote writes require durable recovery and cannot be enclosed in a local inventory transaction.
11. **Optional memberships:** customer plans/entitlements and benefit usage, separated from staff access roles; disabled until implemented.

The HTTP API and worker can deploy separately from one codebase. Critical inventory changes complete synchronously in PostgreSQL. Email, reports, and expiry scans run in the worker. Do not enqueue a booking and return success before it has committed.

### Proposed stack

| Layer | Choice | Reason |
|---|---|---|
| Backend | TypeScript with NestJS, supported Node.js LTS | Explicit modules and separate partner controllers |
| Database | Managed PostgreSQL | Transactions, row locks, constraints, durable identity records |
| Data access | SQL migrations and a query layer with explicit transactions | Make locking and constraint behavior visible and reviewable |
| Operations UI | React with TypeScript | Small staff-facing calendar and integration screens |
| Background work | PostgreSQL outbox + worker initially | Avoid a broker dependency for the initial volume |
| API contracts | OpenAPI and partner fixtures/schema validation | Prevent accidental changes to partner response shapes |
| Tests | Unit tests, real-PostgreSQL integration tests, contract tests, k6 load tests | Validate business rules, races, and latency |
| Deployment | Containers, managed ingress and PostgreSQL | Reproducible sandbox and production |
| Observability | OpenTelemetry-compatible traces, metrics, structured logs | Follow calls from partner request through DB commit |

NestJS is a proposed choice, not a requirement from either partner. Its [official documentation](https://docs.nestjs.com/) describes its TypeScript support and application architecture. PostgreSQL provides the [row locks](https://www.postgresql.org/docs/current/explicit-locking.html) and [constraints](https://www.postgresql.org/docs/current/ddl-constraints.html) used by this design.

Do not add Redis to make inventory safe. It may later support distributed rate limiting or metadata caching. Availability should read the primary database in the MVP; replicas or ordinary TTL caches can violate KheloMore's read-your-writes requirement.

If hosting on AWS, a practical production option is a load balancer, two API tasks across availability zones, a worker, RDS PostgreSQL Multi-AZ, secrets management, and centralized monitoring. AWS documents the [Multi-AZ standby/failover model](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZSingleStandby.html). Cloud provider, region, costs, database sizing, and recovery objectives remain deployment decisions; no infrastructure should be purchased based on this proposal alone.

## 4. Data model and invariants

| Entity | Important fields and constraints |
|---|---|
| `organizations` / `users` / `staff_memberships` | Customer account ownership and property-scoped staff roles; distinct from customer memberships |
| `venues` | Organization, stable venue ID, address, timezone |
| `property_configuration_versions` | Draft/validated/active config, effective date, actor; resolved defaults and overrides |
| `property_modules` | Supported module enablement, dependencies and lifecycle; product entitlement separate from staff permission |
| `provider_definitions` | Implemented adapter key/version and capability manifest |
| `inventory_backends` | Property authority mode and connector configuration; changes require migration |
| `courts` / `court_sports` | Stable physical resource ID; active flag; sports share the same inventory |
| `court_schedule_versions` | Native duration, anchor/opening hours, effective dates, booking horizon |
| `calendar_overrides` | Holidays, closures, special operating hours |
| `rate_rules` | Applicable period and integer minor-unit price |
| `partner_integrations` | Property/provider instance, environment, flow, certified capabilities, scopes and configuration version |
| `partner_credentials` | Key identifier, verifier hash, scopes, activation/revocation times |
| `partner_resource_mappings` | Partner-visible venue/court/sport IDs to canonical IDs; tenant-scoped uniqueness |
| `inventory_cells` | Court, business date, start/end instants, schedule version; unique court + start instant |
| `allocations` | Inventory cell, owner type, owner ID, source channel, active/released state |
| `order_groups` / `order_entries` | Batch and per-entry Playo identity; held/confirmed/cancelled/expired; expiry |
| `booking_groups` / `booking_entries` | Internal IDs, external reference, state, original ranges and price snapshot |
| `blocks` | Owner channel, block ID, original requested range, active state |
| `external_identities` | Playo order/external order/external booking/Playo booking IDs kept distinct |
| `operation_receipts` | Scope, operation, external identity, canonical slots hash, original successful response |
| `cancellation_intents` | Durable cancellation markers for delayed-create races, subject to agreed partner semantics |
| `financial_events` | Collected/reported/refundable/refunded amounts, currency, partner event identity |
| `audit_events` / `outbox_events` | Actor, transition, trace ID; reliable background delivery |

All operational tables, identities and jobs carry or enforce organization/property context. Future customer membership tables (`member_accounts`, `membership_plans`, `member_entitlements`, `benefit_usage`) belong to their optional module. Module switches cannot bypass allocation invariants or mandatory provider contracts. Disabling a feature preserves existing allocations and their cleanup paths.

Use a partial unique index on `allocations(inventory_cell_id)` for active allocations. A cell can be occupied by a hold, booking, or block, but only one active allocation. Keep historical rows after release. Foreign keys and composite organization/venue ownership checks prevent a partner operating across tenant boundaries.

Pre-create inventory cells for the configured rolling booking horizon, and extend it in a scheduled job. Do not generate overlapping alternative grids for the same physical court. Grid changes require migration/validation against future active bookings and prior partner coordination.

Persist money as integer minor units and serialize using decimal-safe conversion. KheloMore uses INR; Playo's currency and precision must be agreed. Persist both local business date and absolute interval instants. Use half-open intervals `[start, end)` so adjacent bookings do not overlap. KheloMore `23:00 -> 00:00` ends at midnight on the next calendar date; it is valid. `23:00 -> 01:00` crosses midnight and must be split.

Generate KheloMore booking IDs no longer than 36 characters and block IDs no longer than 20. Use database uniqueness with collision retry for compact block IDs; do not truncate full IDs without checking collisions. Venue/court IDs are at most 64 characters. Retain KheloMore reference uniqueness at least 90 days; retain longer-lived identity records unless an agreed retention policy requires otherwise.

## 5. Critical workflows

### Atomic booking and reservation

1. Authenticate, derive organization/integration scope, validate IDs and ranges, and reject duplicate or overlapping entries inside a request.
2. Normalize each requested range to its native inventory cells. A 60-minute request may cover two 30-minute cells. When Playo omits optional `endTime`, derive it only from an agreed duration rule; do not guess.
3. Start a database transaction and serialize the external reference/idempotency identity. The unique reference record handles concurrent identical calls even when there is no existing row to lock.
4. Check an existing operation outcome before checking current inventory. Same authorized identity and same canonical slots returns the original success without reallocation. Different slots returns the partner-appropriate conflict.
5. Lock all affected inventory cells in deterministic court/start order and re-read their current allocation and closure states.
6. For a create or confirmation batch, validate every entry before changing any allocation. On conflict, roll back the entire booking transaction.
7. Create booking/hold identities, allocations, financial snapshots, audit record, receipt, and outbox event in the same transaction.
8. Commit before returning success. The next primary-database availability read sees the committed state.

All staff, Playo, and KheloMore writes use this path. Lock timeouts and deadlock retries are bounded by the response budget; unavailable slots return a business conflict, while lock or database failures return the appropriate technical failure.

### Playo order flow

```mermaid
stateDiagram-v2
    [*] --> HELD: order/create
    HELD --> CONFIRMED: order/confirm
    HELD --> CANCELLED: order/cancel
    HELD --> EXPIRED: agreed hold deadline
    CONFIRMED --> CANCELLED: order/cancel or booking/cancel
```

- `order/create` reserves all requested entries atomically and returns an external order ID per Playo order entry.
- `order/confirm` accepts external order IDs, locks the matching holds/cells, and converts all requested entries to bookings atomically. It returns `bookingIds`, not `orderIds`.
- A held cell is unavailable to every other channel. Confirmation does not briefly release it.
- `order/cancel` releases unconfirmed holds **and cancels linked confirmed booking entries**, including orders whose confirmation succeeded but no corresponding Playo booking was recorded.
- Confirmation versus cancellation versus expiry is serialized using the same DB locks. Confirmation after expiration fails; it must not silently reacquire inventory.
- The database records hold expiry. The worker releases expired holds under locks. The hot allocation path also resolves expired holds transactionally so a delayed worker cannot strand sellable inventory. Release by TTL alone is insufficient.
- Hold duration, payment timing, retries, and repeated confirmation/cancel response behavior must be agreed with Playo before enabling this flow. Do not assume a five- or ten-minute hold.

Proposed development baseline: implement the order flow and retain supported direct-booking configuration. Production flow selection remains subject to Playo confirmation of payment/expiry/retry behavior. Both flows are documented, but neither is selected for this property by the files. Do not infer payment chronology from `paidAtPlayo` in order-create examples. KheloMore remains direct confirmed booking. Play360 hosts the KheloMore sandbox; actual partner onboarding/credentials are not evidenced in the files.

### Playo identities and batch retries

- Order-create `playoOrderId` is a string; direct-create supplies an integer. Normalize to a lossless canonical string and return strings. Do not round large integer IDs through JavaScript's unsafe numeric range; agree ID bounds or use lossless JSON parsing.
- Store `playoOrderId`, `externalOrderId`, `externalBookingId`, and `playoBookingId` as separate identifiers.
- Enforce uniqueness within integration/venue scope as agreed during onboarding. Proposed repeat semantics return the original mappings and reject changed ranges; these are design choices until Playo accepts them.
- Track receipts per operation/batch and identities per entry. Explicitly handle mixed retries containing existing entries plus new entries. Do not cancel or reallocate an existing entry to make a changed batch fit.
- `booking/map` changes identity mapping only. Validate ownership and reject remapping an external booking to a different Playo booking ID. Mapping need not be required to keep a confirmed booking valid.
- Record `price`, `paidAtPlayo`, and optional `clubDiscount` separately. On booking cancel, `price` is the refundable amount, not the original price; `refundAtPlayo` is the reported customer refund.

### KheloMore booking and cancellation

- `POST /v1/bookings` creates the complete booking atomically; return `201` and exact `status: "confirmed"`. Same reference/same slots replays the original success with `200`; changed slots yields `409 IDEMPOTENCY_CONFLICT`.
- Compare canonical slot sets, not JSON formatting or array order. Preserve original successful response IDs and ranges. Customer/payment metadata changes need a documented policy; slot equality controls the specified conflict behavior.
- Price mismatch creates a financial discrepancy record; it must not reject an otherwise valid booking. Payment and customer refunds belong to KheloMore.
- Whole-booking cancel releases only allocations belonging to that booking. Unknown reference returns `404 BOOKING_NOT_FOUND`; repeated cancellation returns `200 cancelled`.
- A Playo booking, hold, or block appears as `held_by: "partner"` to KheloMore. Internally retain the true source channel. KheloMore-owned allocations carry `held_by: "khelomore"` and the required ref.

**Timeout and message ordering need partner agreement.** A successful database commit does not prove the partner received the response. A timeout can cause KheloMore to refund while Play360 still holds a booking. Idempotency alone does not remove that booking.

Proposed mitigation: serialize create and cancel on a durable reference record, retain an unknown-reference cancellation marker while still returning the mandated 404, and prevent a later delayed create from resurrecting the cancelled reference. Agree the late-create error and replay-after-cancellation response with KheloMore: its original-success replay wording could otherwise return `confirmed` for a cancelled booking. Use an exception queue and operational reconciliation until this contract is resolved. Never auto-release a confirmed booking solely because the HTTP connection closed.

KheloMore v1 gives no outbound status lookup or webhook contract. A scheduled local integrity scan can find inconsistent records but cannot independently determine whether KheloMore refunded a booking. Partner-driven availability reconciliation and a documented support/cancel procedure are required.

### KheloMore blocking

- Validate the request shape before side effects. Lock the union of requested cells in stable order.
- Attempt each original requested range. Proposed interpretation: a range is indivisible, while separate ranges in the batch may succeed independently. Confirm this for multi-cell ranges with KheloMore.
- Return one result per original range in the original order. Repeated KheloMore-owned blocks return the existing block ID. Return `200` if any range succeeds, `409` only if none succeeds.
- A block covering multiple native cells needs one stable parent block ID for its original range. Availability can expose that ID for each constituent cell.
- Release only KheloMore-owned blocks within the authorized organization/venue. A supplied block ID takes precedence over time matching, but never bypasses scope or ownership checks.
- A stale release with an old block ID must not remove a newer block for the same time range.
- Cancellation or release recomputes availability from remaining allocations and closures; it does not blindly mark cells free.

## 6. API surface and internal layout

Suggested separate partner base URLs are `/integrations/playo` and `/integrations/khelomore`. Agree configured base URLs with partners; retain their relative paths and payloads.

| Playo relative endpoint | Core operation |
|---|---|
| `GET /availability?venue_id=...&sport_id=...&date=...` | Read sport-filtered native grid |
| `POST /order/create` | Reserve atomic batch |
| `POST /order/confirm` | Confirm atomic batch |
| `POST /order/cancel` | Cancel orders and linked bookings |
| `POST /booking/create` | Direct confirmed atomic batch, when enabled |
| `POST /booking/cancel` | Cancel listed entries atomically |
| `POST /booking/map` | Attach Playo booking identities |

| KheloMore relative endpoint | Core operation |
|---|---|
| `GET /v1/venues` | Scoped discovery |
| `GET /v1/venues/{venue_id}/availability` | Full venue grid with ownership |
| `POST /v1/bookings` | Direct confirmed group |
| `POST /v1/bookings/{km_booking_ref}/cancel` | Cancel complete group |
| `POST /v1/blocks` | Partial-success blocks |
| `POST /v1/blocks/release` | Ownership-aware release |

Internal API operations cover catalog setup, daily calendar, manual booking/cancellation, staff block/release, rates, integration status, audit and exceptions. Use staff authentication and venue roles, rather than partner API keys, for these routes.

```text
apps/api/src/
  identity/
  configuration/
  onboarding/
  catalog/
  pricing/
  inventory/
  inventory-backends/managed/
  orders/
  bookings/
  finance/
  integrations/playo/
  integrations/khelomore/
  integrations/registry/
  operations/
apps/worker/
apps/admin/
packages/contracts/
packages/database/
tests/contracts/
tests/concurrency/
infra/
```

No external HTTP request should run inside an inventory transaction. Partner adapters call domain services; they do not each implement their own availability check and insert logic.

Provider adapters and inventory connectors are distinct extensions. Adding a property with existing capabilities requires configuration; adding a new protocol requires an adapter and certification. The canonical operation layer resolves property scope, active policies and backend capabilities before dispatching to the authoritative backend. A future connector uses remote atomic operations plus durable local receipts/recovery; the managed SQL allocation algorithm remains internal to managed mode.

## 7. Technical backlog

Estimates are engineering person-days including implementation and focused testing, not fixed delivery promises. Dependencies are task IDs.

| ID | Task and reviewable deliverable | Depends on | Owner role | Days |
|---|---|---|---|---|
| T01 | Requirements matrix; resolve flow, expiry, retries, horizons and ambiguous semantics | — | Tech lead + partner contacts | 2–3 |
| T02 | Backend skeleton, local PostgreSQL, migrations, CI and environment configuration | T01 baseline | Backend | 2–3 |
| T03 | Organizations, roles, scoped API keys, key rotation and masked request logging | T02 | Backend | 2–3 |
| T04 | Venue/court/sport catalog, partner mappings, versioned schedules and seed fixtures | T02 | Backend | 3–4 |
| T05 | Cell generation, calendars, native range expansion, midnight/horizon validation | T04 | Backend | 3–5 |
| T06 | Editable resource/channel rates, manual price entry/audited overrides, decimal-safe amounts and snapshots | T04 | Backend | 2–3 |
| T07 | Transactional allocation, deterministic locks, uniqueness, atomic batches | T03,T05 | Backend | 4–6 |
| T08 | Durable receipts/external identities, retries, cancellation state transitions | T07 | Backend | 3–5 |
| T09 | Canonical availability query, complete grids, ownership and primary reads | T05,T06,T07 | Backend | 2–3 |
| T10 | KheloMore discovery, availability, create and whole-booking cancel adapters | T08,T09 | Backend | 3–4 |
| T11 | KheloMore partial blocks, repeat block IDs and scoped release | T07,T09 | Backend | 2–3 |
| T12 | Playo holds, expiry resolution, create/confirm/cancel adapter | T08,T09; agreed Playo contract | Backend | 4–6 |
| T13 | Playo direct-create setting, batch booking cancel and booking map | T08,T09 | Backend | 2–4 |
| T14 | Financial collection/refund events and discrepancy report | T06,T10,T13 | Backend | 2–3 |
| T15 | Worker/outbox, failed-job handling, integrity scan and exception queue | T08 | Backend | 2–3 |
| T16 | Staff calendar, manual booking/block, mappings and audit views | T03,T04,T07,T09 | Frontend | 5–7 |
| T17 | Sandbox fixtures and all partner contract/certification checks | T10,T11,T12,T13 | QA + backend | 3–5 |
| T18 | Cross-channel race, timeout, crash, expiry and idempotency tests | T07,T08,T12,T15 | QA + backend | 3–4 |
| T19 | Load/latency checks, per-key limits and dashboard alerts | T09,T10,T12 | QA + operations | 2–3 |
| T20 | Staging/production deployment, backups/restore drill, secrets and runbooks | T02,T03,T15 | Operations | 3–4 |
| T21 | Partner sandbox certification, mapping review and one-venue pilot | T14,T16–T20 | Team + partners | 3–5 |
| T22 | Typed property config, module dependencies, version activation and server enforcement | T03,T04 | Backend | 3–5 |
| T23 | Provider registry, capability checks, inventory interface and managed implementation | T04,T07,T22 | Backend | 3–4 |
| T24 | Property onboarding/configuration console and two-property fixtures | T16,T22,T23 | Backend + frontend | 3–5 |
| T25 | Cross-property isolation, different-module configurations and extension contract checks | T17,T18,T24 | QA + backend | 2–3 |

Historical initial estimate: 68–103 person-days, including configurable product foundations. It predates completed integrations/worker and the newly included membership sale/renewal scope; do not use it as a remaining-work estimate. T01 includes product requirements and T21 depends on T25. Provider controllers use T23's registry/backend interface. Partner waiting time is additional. Re-estimate remaining staff/membership work using the S1–S6 plan in docs/engineering/STAFF_MEMBERSHIP_HARNESS.md. A third provider and actual external connector remain follow-on work.

Refinements to task acceptance: T03 separates new-manual-price entry from finance read/edit permissions; T06 allows receptionist entry and audited owner/manager edits; T16 supports direct receptionist confirmation and operator requests; T17/T25 verify restricted-role redaction across responses, exports, audit views and notifications. T20 evaluates the exact GoDaddy plan rather than assuming managed cloud infrastructure. Re-estimate affected tasks during sprint planning if hosting operations expand scope.

## 8. Phased implementation and exit gates

Revised indicative schedule: approximately 10–12 calendar weeks with two backend engineers, frontend support, and shared QA/operations availability. This includes configurable product foundations and assumes timely partner answers, managed inventory at the first property and no existing-data migration. Final scheduling follows Phase 0.

| Phase | Indicative window | Deliverables | Exit gate |
|---|---|---|---|
| 0: Product and contract baseline | Week 1 | Refined requirements, first-property profile, authority/flow choices and fixtures | Product defaults recorded; critical provider behavior clarified |
| 1: Configurable platform and catalog | Weeks 2–3 | T02–T06,T22; tenant roles, versioned config, schedules and modules | Two test properties have independent settings and scoped access |
| 2: Shared engine and extension interfaces | Weeks 4–5 | T07–T09,T23; receipts, managed inventory interface and registry | Atomic allocation, read-after-write and capability validation pass |
| 3: KheloMore sandbox | Week 6 | T10–T11, per-property mappings and collection records | Local certification passes; disabled property/provider combinations rejected |
| 4: Playo sandbox | Weeks 7–8 | T12–T13, holds/cleanup and per-property flow settings | Contract and cross-channel race checks pass |
| 5: Onboarding and hardening | Weeks 9–10 | T14–T20,T24–T25; console, onboarding, load/restore checks | Second test property onboarded without code fork; isolation and SLO checks pass |
| 6: First-property production pilot | Weeks 11–12 | T21 and daily exception review | Partner sign-off, correct property profile and no unresolved inventory incidents |

Next development sequence: staff identity/permissions, configured local pricing, staff walk-ins, membership sales/renewals, React console and release hardening. Detailed tasks/exit gates are in docs/engineering/STAFF_MEMBERSHIP_HARNESS.md. Later phases add production properties, providers and identified external inventory connectors; broader membership benefits need defined policies before activation.

Start frontend work once internal API contracts are stable in Phase 2. Start deployment automation in Phase 1. These work streams overlap; production release gates remain sequential.

### Phase 0 questions that materially affect implementation

1. First-property authority confirmed: no existing software, Play360-managed inventory and manual/walk-in pricing. Configure sports/resources, hours, grids, KheloMore availability rates and staff permissions through onboarding. Check for future commitments recorded manually. External authority remains a later property-specific option.
2. Which Playo flow is selected per venue? Does reservation precede payment? What hold duration and expiry/late-confirm policy does Playo accept?
3. What are Playo's timeout, retry, HTTP error, unknown-ID, repeated-cancel and mixed-batch replay semantics? How is missing `endTime` derived?
4. Confirm Playo timezone, currency/precision, overnight behavior, ID scope/size, `clubDiscount`, pricing ownership and cancellation policy. Availability currently has no specified price field.
5. Confirm KheloMore late-create-after-cancel and replay-after-cancellation behavior, timeout refund/cancel guarantees, and the support reconciliation process.
6. Confirm KheloMore multi-cell block ranges, overlapping block retries, and how `held_by` is represented when the unavailable status is `closed` (the draft requires a holder even though closure has no owner).
7. Confirm expected venues/courts, peak traffic, booking horizons, partner-specific schedules, and whether shared-capacity activities are actually needed.
8. Confirm hosting constraints, staff roles, financial retention, customer-data retention, pilot contacts and escalation ownership.

These questions do not stop catalog, schema, shared engine, and test-fixture work. Do not invent partner behavior to close a release gate.

## 9. Verification plan

- Run every KheloMore certification case in the supplied spec, including case 15a. Include the requirement to ignore unknown fields.
- Verify exact Playo string status values, JSON booleans, per-entry response mappings, default customer contacts, integer/string ID differences, and `bookingIds` on confirmation/mapping.
- Test all-or-nothing creates/confirmations/cancellations, including invalid entries and duplicate/overlapping ranges.
- Race Playo hold, Playo direct booking, KheloMore booking and staff block on one cell. Exactly one incompatible allocation may succeed.
- Test disjoint cells concurrently to ensure the locking scheme does not serialize an entire venue unnecessarily.
- Retry the same external ID concurrently; verify stable response IDs and one allocation. Test changed slots and reordered slots.
- Race confirm/cancel/expiry; test cancellation before delayed create, lost response after commit, cancelled booking replay and stale block release.
- Test multi-native-cell requests, end-at-midnight, past/future horizons, special hours, inactive courts and overlapping sport mappings.
- Test Playo `/order/cancel` after confirmation and repeated cleanup without duplicate refund records.
- Verify KheloMore primary-read availability immediately after every successful mutation; Playo-held cells must be unavailable.
- Test cross-organization and cross-venue key access on ID-only confirm/cancel/map/release routes, not only routes containing venue IDs.
- Test API key overlap/revocation, per-key rate limits, `Retry-After`, and log redaction.
- Run load checks at >=10 requests/second per key with realistic full-venue grids and contention. Include the specified 100-call availability certification sample plus a representative sustained workload.
- Test worker restart/outbox redelivery, database transaction rollback on process failure, backup restoration and deployment rollback.
- Test two properties with different enabled providers, offline permissions, grids and rates; onboarding must not require source changes.
- Test disabled modules on APIs and workers, while cancellation/release for existing records continues to work.
- Test versioned configuration activation, dependency validation, future-booking migration guardrails and organization/property context in jobs and exports.
- Test adapter capability validation and the managed inventory backend interface independently of provider wire formats.
- Verify manual booking price entry, explicit zero-price handling, override authorization, collected/balance records and immutable historical price snapshots. Verify KheloMore available slots carry configured prices, incoming provider amounts remain distinct and KheloMore price mismatch does not reject a booking.
- Verify receptionists can enter a new manual price and confirm without approval but cannot read rates/historical amounts or edit existing financial records. Operators cannot enter prices. Cover nested payloads, exports, errors, audit, notifications and live updates. Race receptionist and provider booking creation; exactly one incompatible allocation may succeed. Pending operator requests are not confirmed allocations.

## 10. Production operations and rollout

Latest hosting decision: GoDaddy Linux VPS for the first property (17 resources: 4 badminton, 4 table tennis, 1 cricket, 8 snooker). Initial sizing recommendation is 2 vCPU/4 GB, validated through partner-rate mixed traffic tests; 4 vCPU/8 GB is the optional headroom choice. Keep builds/load generators off production. A 408-resource-hour/day scenario does not establish booking request concurrency. See HOSTING_OPTIONS.md for sizing calculations and upgrade criteria.

Initial hosting preference is GoDaddy. See PRODUCT_REQUIREMENTS.md for verified Node.js support and plan-dependent constraints. Keep the NestJS/React/PostgreSQL stack; evaluate Linux VPS or the Node.js product rather than assume ordinary shared hosting compatibility. GoDaddy Node.js deployment requires build/start scripts and binding the assigned `PORT`; verify compiler dependencies and worker/database support. With a VPS, manage process/container restarts, database security, backups, restores and patching explicitly. A single VPS does not provide the multi-zone redundancy in the optional AWS architecture.

- Separate sandbox and production database, credentials, URLs and customer fixtures. Sandbox contains at least one venue and two courts and follows production behavior.
- Store secret verifiers safely; provide raw keys securely once. Support overlapping rotation, scoped revocation and environment separation.
- Keep customer contact fields out of normal logs, request captures and metrics labels. Audit customer data access through staff roles.
- Monitor availability/mutation latency, error rates, conflicts, lock waits, rate limits, expired holds, worker delay, mapping failures and exception queue age.
- Use a per-partner/per-venue enable switch. Disable new bookings during an incident while keeping availability, cancellation and release reachable when safe. Partner communication is part of the incident procedure.
- Keep availability honest: disabling partner sales must be coordinated rather than advertising cells as bookable and rejecting every create.
- Establish backup retention, recovery-point/recovery-time objectives and an owner for restoration before go-live; verify with a restore drill.
- Certify both partners, review mappings and native grids, and pilot one venue with daily booking/refund exception review before expanding.
- Agree the observation period and numeric rollout thresholds in Phase 0. Require no unresolved overselling, stranded holds, or refunded-but-active bookings at expansion.
- Roll back deployment with backward-compatible schema migrations. A rollback must preserve live bookings, identities and cancellations; never restore an old database as a routine code rollback.
- Announce grid/court/hour changes before activation. KheloMore planned maintenance requires at least 48 hours' notice.

## 11. First implementation sprint

The original backend/integration sprint and operational worker are implemented locally. The next sprint is S1 staff authentication and scoped permissions in docs/engineering/STAFF_MEMBERSHIP_HARNESS.md. Follow with configured minimum pricing, shared-engine walk-ins and property membership sale/renewal. Real external connectors remain separate deliveries.

The most important deliverable is a correct shared booking engine. Partner endpoint count is small; transaction behavior, identity mapping and failure recovery determine whether the integration is safe to operate.
## Confirmed channel pricing update — 14 October 2026
Walk-ins, KheloMore and Playo require independent owner/admin-configurable weekday/weekend sport/category rates per property. No shared-price default or implicit cross-channel fallback. Preserve provider financial facts, historical receipts, walk-in floors and shared physical inventory. See docs/engineering/CHANNEL_PRICING_HARNESS.md for permissions, contract boundaries, migration rules and phased verification. This is confirmed planned work, not implemented channel administration or partner price synchronization.

## Channel pricing implementation — 14 October 2026

Migration 019 and owner/scoped-manager UI/API now configure independent weekday/weekend rates for walk_in, khelomore and playo. Walk-in resolver filters its channel; KheloMore availability resolves current configured channel rates even for previously generated cells. Existing partner payment/replay and allocation semantics remain unchanged. Playo rates are stored locally with an explicit unsynchronized notice because its supplied availability contract has no price field. Earlier pending statements are historical; see docs/engineering/CHANNEL_PRICING_RUNBOOK.md for setup, actual contracts, missing-rate behavior and rollback compatibility. Partner production remains gated.

## Manual District bookings — 14 October 2026

District collects payment; staff enters app/email notifications manually. Migration 020, staff entry/register, shared atomic allocation, source-scoped duplicate protection, owner/manager cancellation reasons and versioned reconciliation are implemented. Reports separate manually reported District collections/cancellation value from walk-ins and API-provider collections. No remote synchronization, refund issuance or notification ingestion. Read docs/engineering/DISTRICT_MANUAL_HARNESS.md, DISTRICT_MANUAL_PLAN.md and DISTRICT_MANUAL_RUNBOOK.md. Local persistent migration/setup and actual verification status are recorded in the runbook.

## Operating hours administration — 23 October 2026

Owner/assigned manager Courts & hours UI and scoped staff APIs implement per-resource schedules with sport-group bulk selection, native duration and active status. Migration 021 adds before/after audit. Versioned atomic activation preserves historical and unaffected allocations, rejects changed grids with today/future allocation history, requires partner-coordination acknowledgement and invalidates old quotes. No future-dated committed-grid migration or automatic partner notification. Read docs/engineering/OPERATING_HOURS_HARNESS.md and docs/engineering/OPERATING_HOURS_RUNBOOK.md for actual contracts/safeguards.

## Goods stock — 24 October 2026

User narrowed scope to generic goods purchases/sales; rentals/deposits are deferred. Migration 022 and Stock & goods UI/API implement property/environment-scoped catalog, purchase receipts/costs/supplier invoices, staff sales, reasoned adjustments, durable references, nonnegative balances, owner history and CSV preview/atomic import/export. Receptionists sell/read current stock; owners/managers administer/purchase/import/export. Existing owner reports separate goods sales and purchase acquisition values; no COGS/profit or payment verification. Read docs/engineering/GOODS_STOCK_HARNESS.md, docs/engineering/GOODS_STOCK_PLAN.md and docs/engineering/GOODS_STOCK_RUNBOOK.md for actual contracts, rollout and limitations.



24 October 2026: booking-linked hourly badminton/table-tennis equipment rentals supersede the earlier rental deferral. Admin-configured rate x booked duration x quantity; manual returns, shared available stock for sale/rent, no deposits/overtime in the initial slice. See docs/engineering/EQUIPMENT_RENTALS_HARNESS.md and EQUIPMENT_RENTALS_RUNBOOK.md.


## Planned manual channel availability ? 25 October 2026

Owners/managers can configure weekly sales eligibility and date/time/resource exceptions independently for Playo and KheloMore, then manually reopen free slots if desired. Existing valid holds may confirm before original expiry; bookings/cleanup remain intact. District requires manual external close/reopen acknowledgement; walk-ins remain unchanged. Do not use fake bookings/blocks, remove mappings, change physical hours or infer payment/refund effects. No automatic demand-based reopening in first scope. Requirements/design only, NOT implemented; see [requirements](docs/engineering/CHANNEL_AVAILABILITY_REQUIREMENTS.md), [harness](docs/engineering/CHANNEL_AVAILABILITY_HARNESS.md) and [phased plan](docs/engineering/CHANNEL_AVAILABILITY_IMPLEMENTATION_PLAN.md). Provider wire ambiguities must be settled during sandbox UAT before production activation.
