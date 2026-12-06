# Channel availability: manual closure and reopening

Status: requirements/design only; NOT implemented or partner-certified. Prepared 25 October 2026. User requested weekend preference for KheloMore, configurable closure of other sales channels, and manual reopening when demand is low. Automatic demand thresholds/cutoffs are later scope.

## 1. Desired result

An owner/assigned manager can stop NEW bookings through one API partner for selected courts and booking dates/times while keeping the same physically free slots bookable through another partner. They can reverse that restriction manually without changing the physical inventory, prices or existing bookings.

Example: C1-C4 are open for KheloMore on Saturday/Sunday; new Playo sales are closed. At any point the manager may reopen Playo for a chosen weekend or a subset of its hours. Only physically free slots become available through Playo; a KheloMore booking, live hold, maintenance block, inactive resource or operating-hours closure still prevents allocation.

An open channel is permission to sell FREE inventory, not an inventory guarantee, allocation, reservation, customer redirect or guaranteed marketplace visibility. No fake bookings, fake customer payments, maintenance blocks, mapping removal or rate changes are used to prefer a channel.

## 2. Existing authorities and compatibility

- [Product requirements](../../PRODUCT_REQUIREMENTS.md): organization/property/resource isolation, optional modules, configurable hours/grids, shared physical inventory and staff roles.
- [Architecture](../../ARCHITECTURE_AND_IMPLEMENTATION_PLAN.md): modular monolith, shared transactional allocation, durable identities, provider adapters and production certification gates.
- [KheloMore specification](../../khelomore-venue-partner-api-spec.md), sections 4.1-4.6, 6 and 7: mapped IDs, full native availability, exact states/ownership, atomic creation, cancellation, physical blocks and replay.
- [Playo source](../../playo-api_integration) and [Postman collection](../../playo-postman-collection.json): full relevant court/slot availability, boolean available, order/direct flows, confirmations/cleanup, failure envelopes.
- [KheloMore harness](KHELOMORE_INTEGRATION.md), [Playo harness](PLAYO_INTEGRATION.md), [channel pricing](CHANNEL_PRICING_HARNESS.md), [operating hours](OPERATING_HOURS_HARNESS.md), [District manual entry](DISTRICT_MANUAL_HARNESS.md), [staff booking harness](STAFF_BOOKINGS_HARNESS.md), [UI harness](ADMIN_UI_HARNESS.md).

Channel availability is independent of channel pricing and physical operating hours. Publishing a rule must not create a new physical grid/configuration version, change slot length/rates, change provider IDs or enable a disabled/uncertified provider. Existing provider authorization, timeouts, rate limits, payment facts and error contracts still apply.

## 3. Confirmed scope versus proposed defaults

Confirmed: configurable weekend channel restriction; manual reopening when desired; preserve shared inventory and genuine booking records. No automatic reopening by occupancy or timer in this delivery.

Confirmed first delivery: API enforcement for KheloMore and Playo; District closure/reopening checklist only because District has no connected API. Walk-in booking behavior remains unchanged. The owner can configure either API channel independently; no rule hardcodes KheloMore preference for every property.

Confirmed safety rule: grandfather still-valid holds created before closure, allowing normal confirmation until their original expiry. Closing a channel must not silently cancel them. Replays never extend hold expiry. This is distinct from allowing NEW holds after closure.

No existing property's weekend schedule or current bookings change when the feature is deployed. An explicit owner/manager save is required to activate restrictions.

## 4. Configuration and access

Add an owner/manager screen named **Channel availability**. Receptionists may view operational open/closed information but cannot edit or reopen channels. Operator login remains outside current implemented scope. Partner keys cannot administer policies.

Each policy belongs to organization + property + environment + actual integration/channel. Derive tenant and permitted property from authenticated access; validate every selected resource and integration relationship. Local/sandbox rules must not affect production.

Required controls:

| Control | Requirement |
|---|---|
| Partner | Playo or KheloMore; show mapped/unmapped and integration enabled/certification status |
| Courts/resources | Entire property or explicit resource selection; sport selector can bulk-select courts |
| Recurrence | Explicit weekdays, with optional first/last booking dates; no hardcoded weekend business rule |
| Booking time | Full operating day or one/more native-grid-aligned time windows |
| State | Open for new sales / Closed for new sales |
| Exception | Specific booking date or bounded date range; can reopen only selected hours/courts |
| Reason | Required for changes, including reopening/removing an exception |
| Preview | Effective per-channel schedule, affected resources, current bookings/holds and external limitations |
| Version | Expected policy version; stale save conflicts instead of overwriting another manager |

Rules target the booking's local date/time, not the date/time when the customer makes the request. Reopening next Sunday's 4-6 PM slots makes those future slots sellable as soon as the override is saved; it does not wait until Sunday 4 PM to activate. Scheduling publication based on wall-clock time is not required initially.

Times use each supported property's timezone (initial implementation supports IST); UI uses AM/PM and ordinal dates, contracts use canonical local dates/24-hour times. A date range is inclusive by booking date; slot intervals are half-open [start,end). Midnight closing is end-of-date; full-day means [00:00,24:00). Cross-midnight windows must be split into two explicit day windows. No silent rounding for mixed grids.

If sport bulk selection is saved as explicit resource IDs, the preview must say that newly onboarded courts are not automatically included. Property-wide rules include future mapped resources. New-resource onboarding must preview inherited policy and flag resource-specific rule gaps.

Keep weekend availability weekdays independent of weekday/weekend price calendars. Existing channel prices remain authoritative when a channel is open.

## 5. Deterministic resolution

1. Authentication, property access, environment, mapping and provider enablement/certification gates remain mandatory.
2. Physical closure/inactive resources and actual bookings/live holds/blocks always prevent new sales.
3. For physically free cells, apply a matching date-specific exception, otherwise a matching weekly rule, otherwise open (existing behavior).
4. A more specific reopen may supersede a weekly close, but never supersedes physical unavailability, missing mapping or disabled modules/providers.

Reject ambiguous overlapping rules of the same tier for intersecting resource/channel/day/time scope. Do not use undocumented last-save-wins precedence. A property-wide weekly closure and a court-specific DATE exception are supported; two conflicting date exceptions for the same cell are not. Removing an exception restores the underlying weekly rule, not necessarily open.

Check every native cell of every fresh requested range. If any cell is closed for the requesting sales channel, the complete booking/order creation batch fails with no new allocation/receipt/payment facts. A range partly open is not silently shortened. Holds and confirmed inventory remain shared across all channels and sports using the same physical resource.

## 6. Partner endpoint requirements

### KheloMore

Actual root is `/integrations/khelomore/v1`; relative `/v1` examples in their specification do not require changing our agreed base URL.

| Endpoint | Required behavior with channel rules |
|---|---|
| `GET /venues` | Preserve stable mapped venue/court catalog, native hours and IDs. Do not remove courts or mark a physically active court inactive to implement temporary sales restrictions. |
| `GET /venues/:venue_id/availability` | Keep full mapped native grid. Preserve actual booked/blocked ownership. For physically free but policy-closed cells, serialize a partner-agreed unavailable representation. Reopened free cells return available with the current KheloMore price. |
| `POST /bookings` | After authorized durable-replay lookup, recheck policy inside the allocation transaction for all fresh cells. Policy rejection uses documented `409 SLOT_UNAVAILABLE` and appropriate unavailable_slots details, with no allocation. Keep 201 new / 200 identical replay and existing terminal/reference behavior. Price mismatch remains independent and is not a rejection reason. |
| `POST /bookings/:ref/cancel` | Authorized cancellation remains possible despite sales closure; retain unknown 404/no-op and repeated cancellation rules. Freed inventory is re-evaluated by physical state AND channel policy; it is not automatically sellable through a closed channel. |
| `POST /blocks` | Existing contract is a PHYSICAL block across channels, not channel sales configuration. Preserve partial-success/ownership semantics. Do not convert a KheloMore admin block into a local channel-only restriction. Sales rules alone do not reject this administrative block operation. |
| `POST /blocks/release` | Owned cleanup/replay remains available. Releasing a physical block does not reopen a closed sales policy. Never release another party's bookings/blocks. |

**Explicit contract gap:** section 4.2 defines booked/blocked/closed, full-grid output and accurate held_by. `closed` is described as operating-hours/day closure; no explicit channel-commercial-closure state exists. A candidate representation is `blocked` with `held_by: partner` for a local channel restriction, without inventing an allocation/ref. This is a PROPOSAL requiring KheloMore agreement, not a documented guarantee. Do not mislabel an actual KheloMore booking/block or invent khelomore_ref. Agree the representation before production activation.

**Cancellation clarification:** their section 4.4 says cancelled slots become available unless another booking/block holds them. A channel sales restriction adds another eligibility condition; explicitly agree this with KheloMore. Do not silently reinterpret their statement as blanket permission for channel policies.

Missing configured prices on reopened/free KheloMore cells must retain explicit missing-rate failure; never advertise zero or borrow Playo/walk-in rates. A policy-closed cell need not resolve an available-slot price; failure to price a closed cell should not accidentally fail other otherwise valid availability entries.

### Playo

Play360 serves Playo endpoints under `/integrations/playo/v1`. Preserve requestStatus strings, ID types, schemas and local/provisional transport policies.

| Endpoint | Required behavior with channel rules |
|---|---|
| `GET /availability` | Return all relevant mapped courts/native slots. available = physical availability AND Playo sales eligibility. Closed-for-sales cells return available:false. Preserve ticketsAvailable:0 for exclusive court booking; do not use it as the closure switch. No invented price/policy fields. |
| `POST /order/create` | New holds require all cells open for Playo. Identical existing hold replays preserve original IDs/expiry; changed/expired/terminal behavior stays unchanged. Mixed old/new batches apply eligibility to new entries only and fail atomically if a fresh entry is denied. |
| `POST /order/confirm` | Confirmed local grandfather rule: a previously issued valid hold can confirm even if sales are now closed. Never confirm an expired/cancelled hold or silently allocate new cells. Duplicate confirmed retries recover original identity. User confirmed this rule; Playo production agreement remains required. |
| `POST /order/cancel` | Preserve cleanup of holds AND associated confirmed bookings, even after channel closure, per the supplied mandatory rule. No refund inference. |
| `POST /booking/create` | Direct-flow fresh bookings require all cells eligible inside the transaction. Preserve direct numeric-ID requirements, atomic batches and receipt replay. |
| `POST /booking/cancel` | Identity/ownership/refund-fact validation unchanged; closure must not block cleanup or create a second refund. |
| `POST /booking/map` | Existing authorized mapping acknowledgement remains usable; it must neither allocate inventory nor be treated as a new sale. |

The supplied Playo contract establishes available:boolean and requestStatus failure envelopes. It does NOT define channel-sales rules, rejection HTTP statuses, polling freshness or in-flight-hold policy. Proposed local denial is existing 409 / requestStatus:"0" with a slot-unavailable message; no new unsupported code is asserted as partner-approved. Agree those behaviors during sandbox UAT.

### District and walk-ins

District has no integration: Play360 cannot hide/reopen listings in the District customer app. Show a manual action/checklist, affected dates/courts, staff acknowledgement time/actor and state such as pending external action / marked done. Never label a local save as externally synchronized or automatically verified. A new override/revision invalidates acknowledgements for the changed scope.

Do not reject recording a genuine already-received District booking solely because a local advisory sales rule says closed: recording is reconciliation of an external fact, not initiating an external sale. Show an out-of-policy warning and retain normal physical conflict checks. If occupied, fail without overwriting inventory and escalate the external conflict through existing manual resolution; no extra allocation, automatic refund or fabricated success.

Walk-in eligibility and minimum prices stay unchanged in the proposed first scope. Staff may continue filling free courts, which then correctly makes those cells unavailable to every API partner. Do not infer a walk-in restriction or receptionist approval workflow from this feature.

## 7. Reliability, identity and concurrency

- Durable replay precedes new-sales policy checks after live authorization: closing/reopening must not change original successful IDs, amounts, expiry or terminal state. A pure replay can succeed under closure; a failed fresh attempt reserves no reference/inventory and may later succeed when reopened under existing partner semantics.
- Serialize fresh creation against policy publication at the database level. A request observes one committed policy version, never half of a multi-resource save. If creation commits before closure, preserve it; if closure commits first, deny the fresh sale. Document a single lock order compatible with existing reference/resource-day locks; test edit/create deadlocks and bounded lock timeouts.
- Use a per-property/environment/channel policy-head row (pre-provisioned or locked safely when first created), immutable policy versions and atomic head activation. Shared/exclusive row locks or an equivalent reviewed mechanism must cover absence/default-open as well as existing rules; avoid insert phantoms from a missing row.
- Avoid unsafely checking policy only in adapters before allocation, process-local locks, asynchronous synchronization or availability caches. Read primary authoritative policy inside canonical fresh-write transactions. Availability should return a consistent committed physical/policy view.
- Audit actor/reason/old-new versions/affected scope and a policy version on fresh creation where appropriate; do not change existing idempotency hashes by injecting current policy version into the partner request fingerprint.
- Reopening is not a booking mutation and must not release holds, change ownership, generate finance events, extend membership/rental terms or clear genuine maintenance closures.
- Policy reads/updates are scoped by property/environment/integration, not only provider name. A mapping added later must not inherit another property's exception. Disabled modules, expired/revoked keys and production gates win before any open rule.
- No new outward calls, timer/occupancy worker, demand estimator, dynamic pricing, reserved channel quotas or capacity splits in this delivery. Existing timeouts/rate limits remain in force; policy contention rolls the complete mutation back and never confirms a queued operation.
- Partner apps may cache/poll; a successful local save changes our next API read and fresh creation decision, not necessarily their screen instantly. Display this limitation and arrange a sandbox freshness expectation; no invented polling SLA.

## 8. UI actions

Provide **Close new sales**, **Reopen selected slots**, **Remove override** and **Preview effective availability**. Identify booking dates separately from the time of configuration. Reopening dialog shows selected partner/courts/date/time, existing booked/held/blocked quantities, still-free eligible slots and any missing mapping/rate/configuration issue.

Show channel-only closure as a sales-policy indicator in a channel view or details panel, not as a physical maintenance booking/red block on the shared calendar. Existing green/blank availability, blue booked, amber held and red physical-block meanings remain accurate. Operational booking-count cards must not count policy rows as bookings/holds.

Use inline form errors, expected-version conflicts with refresh, preserved valid input and clear timezone/AM-PM dates. Do not expose partner API keys. No revenue data is needed to operate channel rules. Receptionists can see why a channel is closed and request manager action, without edit permission or financial-report access.

## 9. Edge-case acceptance matrix

| Scenario | Expected result |
|---|---|
| Weekend Playo closed, KheloMore open, physical cell free | Playo unavailable/new creation denied; KheloMore bookable if its mapping/rate/config are valid |
| Manager reopens Playo for one Sunday only | Free selected cells reopen; other weekends/courts/hours retain weekly closure |
| Reopened cell is already KheloMore/District/walk-in booked | Stays physically booked on every channel; no override or release |
| C3 held before Playo closure | Existing expiry preserved; proposed normal confirmation allowed; no new hold/refresh after closure |
| Closed policy + expired/cancelled hold replay | Original terminal/expiry failure remains; never resurrect inventory |
| Lost successful response, identical retry after closure | Recover original authorized receipt/IDs; no new sale or payment effect |
| Request partly overlaps closed interval or another court is closed | Atomic booking/order failure, no new partial allocations |
| Two managers publish conflicting edits | One version wins; stale save returns conflict with no partial rule activation |
| Closure vs fresh booking/hold, including an initially absent policy row | One deterministic serialized outcome; no policy bypass, no oversell/deadlock |
| Reopening vs competing partner/walk-in sales | Normal shared allocation constraints allow only one owner |
| Physical maintenance/inactive/day closure while channel is open | Remains unavailable; open sales policy cannot override it |
| Cancel/release under sales closure | Cleanup succeeds under existing ownership rules; freed cell still obeys policy |
| Mapping or price missing on reopen | No fabricated mapping/zero price/fallback; explicit operational warning and provider-consistent failure |
| Same provider in another property/environment | Unaffected; API keys/staff cannot inspect or edit foreign rules |
| Multi-sport physical resource | One physical conflict domain; resource policy cannot create duplicate sports inventory |
| Midnight, Sunday/Monday, date-range last day | Correct local booking-date resolution; no UTC drift or implicit cross-midnight window |
| Mixed 30/60-minute resources | Reject misaligned selected windows or separate the scopes; no silent rounding |
| Remove a reopen exception | Underlying weekly close resumes, not unconditional open |
| District closure/reopen saved locally | Pending manual action; no claim that District app changed; external facts remain recordable |
| API/DB restart or deployment rollback | Persistent policy/version remains; no forgotten restrictions or destructive history rollback |
| Dashboard counts/reports | No fake bookings/financial effects; policy indicators separate from physical status and operational counts |

## 10. Confirmed user decisions and remaining partner confirmations

1. User confirmed: honour pre-closure valid holds, allowing confirmation until original expiry.
2. User confirmed: first scope is Playo/KheloMore enforcement plus District manual checklist, with walk-ins unchanged.
3. KheloMore: agree commercial-closure serialization, unavailable_slots status/ownership and post-cancel behavior under policy closure.
4. Playo: agree availability:false for commercial closure, creation rejection envelope/HTTP behavior and pre-existing-hold confirmation; establish sandbox polling/cache expectations.

These are genuine remaining semantics, not permission to contact partners. Production activation stays gated. Local implementation can use explicitly labelled provisional policies using the user-confirmed safety defaults, without claiming certification.
