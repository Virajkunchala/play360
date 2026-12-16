# Current engineering context

Developer Monitor shows separate observed KheloMore and Playo request counts, server errors, interruptions and the last successful booking request. Use its property-scoped Operations shortcuts for open alerts and inventory reconciliation. See the [Developer Monitor runbook](DEVELOPER_MONITOR_RUNBOOK.md).

Snooker tables support optional, versioned weekday and weekend hourly walk-in prices. The shared lookup uses an explicit table price before the sport default and legacy resource rate. Owners and assigned managers set or clear table prices in Pricing & plans. Timed sessions keep the opening rate, while staff quotes refresh when their effective price changes. Apply migration 036 before starting the updated API. See [Snooker sessions](SNOOKER_SESSIONS_HARNESS.md) and [sport pricing](SPORT_PRICING_HARNESS.md).

Collections module added under Finance and the staff Collections screen. Read [PAYMENTS_HARNESS.md](PAYMENTS_HARNESS.md), [implementation plan](PAYMENTS_IMPLEMENTATION_PLAN.md) and [runbook](PAYMENTS_RUNBOOK.md). Property/environment tracking is opt-in via owner/manager; activation windows prevent guessed legacy balances. Cash/UPI/split receipts, outstanding/refund due, explicit bounded refunds/corrections, per-staff totals, daily cash closing/handover and manual UPI statement review are implemented locally. New membership requests require full payment split atomically when enabled. No automatic bank verification, expenses, automatic float carry-forward or marketplace payment recollection.

Partner cancellation reporting implemented: owner reports/dashboard show confirmation-cohort gross, cancelled and remaining values (cancelled contributes zero), with separate event-dated adjustments/net movement and both booking/cancellation dates. Playo price is booking value; paidAtPlayo/refundAtPlayo stay separate. KheloMore payment.amount is the available value basis. Later cancellations change the current cohort view, not an archived closing balance. No actual settlement/commission inference. No migration required.

Staff activity report: Reports ? Staff activity provides owner/assigned-manager date/staff/action filtering, grouped totals, walk-in price snapshots, goods quantities/unit amounts/immutable balanceAfter, rental issue/return actors and hourly charges, membership requester/approval state and CSV. Dates are action recording dates in IST. Max 5000 records per period; reduce date range on overflow. Current status is separate from the original action; no cancellation actor or cash receipt is inferred. Apply migration027 and restart API. New membership receipts carry environment provenance; older untagged receipts are excluded with a count. Existing aggregate reports remain unchanged. See STAFF_ACTIVITY_HARNESS.md.

## Confirmed decisions

- UI form feedback refinement: shared validation/API errors displayed under action buttons, with invalid-field markers, accessible focus/scroll and preserved values; page banner cleared for form-scoped failures. Quote load/refresh failures local to booking card. No backend/migration changes; browser validation checks recorded in handoff.

- Booking-warning diagnosis: current first available BT01 quote succeeds; BT category configured, TT/Snooker/Cricket not configured in local property. Fixed generic conflict masking via allowlisted pricing reason codes and client-specific messages. Added quote refresh preserving contacts/amount and safe unlock after definite rejection; ambiguous retries retain receipt identity. New Booking respects resource filter. Tests recorded in current handoff; no booking was created during local diagnosis.

- Financial/booking reports implemented: owner/manager-only dashboard cards, date-range daily/source/resource analytics and aggregate CSV. Facts separated into walk-in booking/cancellation value, completed membership payments and partner collection/refund reports; no inferred cash/settlement. Module/tenant/property/environment enforced; cross-property totals excluded. Migration018 applied; full backend112/112, units11/types and browser4/4 passed. REPORTS_RUNBOOK.md records definitions and missing ledgers; preview restarted on3100.

- Blank sport selector diagnosed: existing port3000 process lacked sport-rates (404), updated preview3100 exposes it (401 without auth). Frontend now separates category loading/error/empty/mixed-grid states and loads membership plans independently. Restart current API after updates; use preview3100 for current implementation.

- Final category/tracking verification: 3 browser workflows passed; focused pricing9/9 includes Monday/Saturday/Sunday resolution and future-resource code retention after a second sport association. Full backend109/109 and units11/types passed. Migration017 applied; actual category price values remain owner configuration, not guessed activation defaults.

- Sport-level weekday/weekend pricing and persisted tracking codes implemented with migration 017 (applied locally). Defaults: Sat/Sun weekends; price per native slot. Category overrides legacy resource rates for new quotes, with shared commit validation and day/rate snapshots. Labels BT01/TT01/SN01/CR01 do not change physical IDs or provider mappings. Full regression109/109, pricing9/9, units11/typecheck passed; browser verification recorded separately.

- User requested local BT membership plan and selected INR 3000 for 1 calendar month. Configured and verified through the owner-authenticated API for the first local property; no hardcoded frontend plan/price or fixture default added. Empty-plan selector now explicitly reports no configured plans and disables sale until plans exist. UI typecheck/build passed.

- Latest UI refinement: Dashboard navigation/title, Court/Table plus sport headers, whitespace in available cells, ordinal long dates (10th June 2026) and larger schedule typography. Actual resource/sport configuration preserved. UI strict typecheck/build and all 3 browser scenarios passed, including ordinal date/header checks. No backend/schema changes.

- Stakeholder HTML dashboard adaptation completed: compact four-card live summary, native schedule/date arrows/filter, right actions/court status, bottom scheduled booking ranges and owner/manager channel configuration. Demo metrics/scripts were treated only as reference. All 3 browser tests and 8 pricing/catalog permission cases passed; UI build/types passed. Preview restarted on port 3100 for updated catalog, with existing port 3000 preserved.

- Latest visual request supersedes Bauhaus skin: reference-style navy sidebar, blue actions, rounded white cards, pale background, time-by-resource schedule with native row spans, resource filter and quick actions. Existing dynamic data and role boundaries preserved; no fictional revenue/customer metrics. UI build/types and all 3 real-browser scenarios pass; refreshed preview remains on localhost:3100.

- UI verification: 3 real Chrome/PostgreSQL browser tests, 108 backend regressions, 11 units, strict UI/backend types and production build passed. Session preview runs on localhost:3100 because existing 3000 process was preserved, with temporary matching Origin overrides. Local demo owner created at user request; private password file documented in ADMIN_UI_RUNBOOK.md. No production deployment or new migration.

- First React/Vite Bauhaus-inspired console is implemented: staff login/property selection, dynamic calendar/walk-ins, memberships/owner approvals, pricing/plans, staff controls, account and read-only monitoring. Staff-safe catalog and owner/manager operations gateway added; no service credentials in browser. Built assets served by API same origin. User requested local demo owner; login email demo.owner@play360.local, random password private .local/ui-owner-login.json. See ADMIN_UI_RUNBOOK.md; no production deployment.

- Membership verification: all 107 real-PostgreSQL/API regressions, 11 units and typecheck passed. Migration 016 applied; final focused membership suite includes effective settings read. No development membership plans/accounts automatically seeded. Core APIs ready locally; booking benefits/quotas, suspension/refunds, payments integration and UI remain pending.

- Core membership implementation adds migration 016 and staff memberships APIs for property module override, configurable calendar-month/base prices, enrolment/search, sales/renewals, owner approval/rejection and future recurring price revisions. Receipts/entitlements/audit commit atomically; paid amount must equal charge. Approved recurring price persists after base increases. Membership booking benefits/quotas/refunds/UI remain unimplemented. See MEMBERSHIP_RUNBOOK.md.

- Staff calendar/cleanup/block verification: typecheck and 10 units passed; full PostgreSQL/API regression 102/102. No migration added. Restart API for new routes. Membership backend remains pending; harness records owner-approved recurring price revision for future renewals only.

- Latest staff operations: native calendar, owner/manager staff cancellation and maintenance batch create/release implemented; receptionist cleanup/block denied by confirmed user policy. Existing modules may be disabled without preventing cleanup. No new migration. Customer memberships remain planned in STAFF_CALENDAR_MEMBERSHIP_PLAN.md; owner recurring price changes apply only to future renewals.

- Staff booking verification: 101 full regression tests and 10 units/typecheck passed. Migrations 014/015 applied to development DB; environment included in staff reference uniqueness/replay. Final focused quote/staff suite verifies the latest adjustment. Staff calendar/cancellation/block and customer membership APIs remain pending.

- Staff quote-to-booking implementation: POST staff/bookings and scoped operational GET detail use shared allocation helpers; minimum/final price snapshot and event commit atomically, with property-scoped replay receipts. Migration 014 adds explicit staff provenance without fake integrations; worker/reconciliation include staff records. Cancellation/block/calendar and memberships remain pending. STAFF_BOOKINGS_RUNBOOK.md documents current contracts.

- Pricing P1 verification: typecheck/10 units passed, full regression 97/97, expanded pricing suite 4/4. Includes zero amounts, version races, quote expiry/staleness, permissions and audit rollback. Migration 013 applied to development DB. No staff booking or membership transaction APIs are implied.

- Pricing P1 implemented: local base-rate versions and owner/manager administration, receptionist native-range quote creation/read, five-minute expiry and rate/config refresh checks. Migration 013; local rate amounts are tax-inclusive minor units per native slot, with no schedule/cell/partner price changes. Actual contracts in PRICING_RUNBOOK.md. Staff booking snapshots/floors and membership integration remain pending.

- Next pricing implementation plan is documented in PRICING_HARNESS.md: scoped local base-rate versions, native-range quotes, stale-version/expiry rules, and S3/S4 atomic snapshot integration. Documentation only; pricing APIs remain unimplemented. Initial P1 does not support per-person rates or silently change partner cell pricing.

- Staff invitation/reset APIs now implemented with migration 012 and private local staff:token CLI. Tokens are purpose/environment scoped, expiring and single-use; redemption rechecks issuer authority and resets revoke sessions. Existing-account invitations do not overwrite passwords. External delivery/production owner recovery not implemented. Pricing, staff-booking adapters and memberships remain pending in LOCAL_OPERATIONS_DELIVERY.md.
- Direct staff-login UI uses the pre-existing authenticated staff provisioning API for owners (manager/receptionist) and managers (receptionist at managed property). It replaces the browser invitation form for small properties without email delivery: temporary passwords are entered twice, never persisted in the browser, server-hashed and privately handed over. Owner lifecycle remains protected; Operator is not a persisted assignable role in this release.

- Latest local operations slice adds password change with atomic all-session revocation, self/owner session-revoke endpoints, same-origin CSRF refresh and safe scoped access audit. Invitations/reset, pricing, staff-booking adapters and membership transactions remain pending. LOCAL_OPERATIONS_DELIVERY.md tracks the four-section plan.
- User selected keeping owner-approved recurring membership amount after plan base-price increases until owner changes it. User's yes was interpreted as calendar-month duration/member-rate configuration and fully paid activation; actual plan definitions still need onboarding data.

- Latest S1.1/S1.2 verification: strict typecheck, 10 units and all 90 API/real-PostgreSQL tests passed (7 staff cases). Includes concurrent version conflict, audit failure rollback and stale actor rejection after manager access removal. Migration 011 applied successfully.

- S1.1/S1.2 implemented: staff list/detail, versioned assignment PUT/DELETE, safe manager property projection, atomic session revocation/audit and transactional authority rechecks for assignment/create/deactivate. Migration 011 applied to development DB. Password/invitation/recovery and audit-view routes remain pending; no UI. See STAFF_AUTH_RUNBOOK.md for exact contracts.

- Next S1 completion plan is documented in STAFF_MANAGEMENT_HARNESS.md: list/detail, versioned assignments, session revocation, password lifecycle, invitations/recovery and access audit. Documentation only; these additional routes are not implemented. Initial receptionists operate all resources of assigned properties; resources remain dynamic data. Different customers use separate organizations on shared initial infrastructure/database.

- Staff authentication verification: migration 010 applied to development DB; strict typecheck and 10 units passed; full regression passed 87 tests, then expanded staff suite passed all 5 including session expiry/environment checks. No owner account was created automatically and no messages were sent. Complete invitations/reset/assignment lifecycle before marking S1 finished.

- Latest membership exception: owner approves initial below-base membership price; approved amount carries into subsequent monthly renewals for the same customer/plan. Walk-in floors unchanged. This supersedes blanket membership floors. Staff login/scoped provisioning slice is implemented; full staff lifecycle and membership approval remain pending. See STAFF_AUTH_RUNBOOK.md and STAFF_MEMBERSHIP_HARNESS.md.

- Configurable product for multiple customers/properties; shared PostgreSQL initially.
- First property has no existing booking software: Play360 owns managed inventory.
- 17 resources: badminton 4, table tennis 4, cricket 1, snooker 8.
- Resource definitions, sport associations, hours, duration, horizon and rates are configurable. 24-hour operation is an example, not confirmed.
- Providers call Play360-hosted APIs. Initial providers: Playo and KheloMore.
- Receptionists see applicable base rates, confirm walk-ins and sell/renew memberships; entered prices must be equal to or above owner/admin-configured minimums. Active renewals extend from expiry; expired renewals start from renewal date. Revenue reports/unrestricted historical finance remain owner/manager access. STAFF_MEMBERSHIP_HARNESS.md is the detailed next-phase plan; implementation has not started.
- GoDaddy Linux VPS selected. 4 GB is an initial sizing candidate; 8 GB offers headroom. Production sizing needs measured results.

## Proposed defaults, not partner-confirmed facts

- Playo order reservation/confirmation is the development baseline; direct booking is another documented flow.
- Staff cancellations/maintenance blocks are owner/manager actions; receptionist/operator requests are proposed defaults.
- Membership sale/renewal is now initial-release development scope, disabled until implemented and verified. Actual plan durations/benefits and payment/suspension policy need definition. External backend interface is initial scope; actual remote connector is later scope.
- Names, operating calendars, initial rates, domain and actual VPS purchase are not supplied.

## Production dependencies

- Playo: agree flow, hold expiry, retries, HTTP errors, omitted end-time derivation and replay semantics.
- KheloMore: agree late-create/cancel and replay-after-cancel behavior, multi-cell block ambiguity and operational reconciliation.
- No actual partner keys or completed certification are evidenced in repository docs.
- KheloMore sandbox is hosted by Play360, with at least one venue and two courts.
- Configure first-property data and import any future commitments recorded manually.

## Implementation status: integration foundation

- Implemented: NestJS API/bootstrap, strict environment validation, migration runner, organization/property/resource/config/mapping schema, two configurable property fixtures, scoped hashed credentials, issuance/revocation CLI, operational catalog projections, provider declarations and inventory interface/registry.
- Available endpoints: /health/live, /health/ready and /foundation/:provider properties/resources/capabilities. These are not partner protocol endpoints; actual integration routes remain absent.
- Verification: npm run check passed (typecheck + 3 unit tests). npm run test:local passed 14 real-PostgreSQL/API integration tests using a temporary PostgreSQL 18 process. Temporary process stopped after checks.
- Node 24, NestJS 12, PostgreSQL 18 and TypeScript 5.9 selected with npm lockfile. Windows workspace lacks Docker/native PostgreSQL; Docker Compose and CI service setup are provided, and the dev-only embedded test runner was verified here.
- Both partner wire adapters are implemented locally; see the latest integration records below. Cross-provider hardening/certification and staff UI remain next phases.
- Boundaries: fixture settings are synthetic; no production config activation UI, partner certification, staff-role runtime, booking processing, rate limiting, VPS purchase or deployment has occurred.
- No-Docker development: npm run db:local starts persistent local-only PostgreSQL using DATABASE_URL and retains data under .local/postgres-dev/. Keep its terminal open while running migrations/API in another. Verified migrations/seeds on port 5433 because Windows blocks 5432 here. Existing .env connection format was repaired without exposing credentials; original saved privately under .local.

## Implementation status: managed inventory

- Implemented shared managed backend: native grids/horizons, primary availability, booking/hold batches, durable reference receipts, confirmation/cancellation, bounded expiry, partial blocks, scoped/stale-ID-safe release, closure preservation and atomic event records.
- Migration 003 adds inventory records; migration 004 adds interval exclusion protection through btree_gist. Both applied to the running local development database. Generated 60 sample-configured days for the first property.
- Foundation availability is available with explicit inventory:read permission; existing default catalog keys keep their original scopes. Partner descriptors still have zero implemented wire capabilities.
- Ordinary generated-grid reads avoid allocation locks; mutation locks are per integration/reference and resource-day, with stable row ordering and bounded waits.
- Remaining: partner serialization/certification, cancellation-before-create agreement, supervised expiry/outbox worker, staff sessions/manual commands, advanced override/rate management, UI and deployment.
- Verification: npm run check passed (strict typecheck + 5 unit tests); npm run test:local passed 35 real-PostgreSQL/API tests. Temporary database stopped cleanly; existing user database/processes preserved.

## Implementation status: KheloMore v1

- Six inbound routes implemented at /integrations/khelomore/v1 using scoped opaque venue/court mappings, contract schemas, snake_case responses and primary inventory reads.
- Original wire receipt/customer snapshot commits atomically with allocation. Replays preserve original IDs/body/order; terminal references are not falsely reconfirmed.
- PostgreSQL per-credential rate counters enforce 20 requests/second with Retry-After; independent key quotas do not collide. Mutations have an 8-second SQL transaction budget and bounded pool/query/lock waits. Conflict details use allocation-time ownership snapshots.
- Migration 005 applied to the running local database. Restart API to load the routes. No partner credential exchange, certification or deployment occurred.
- KheloMore cancel-before-create protection uses migration 035. Unknown references return `404 BOOKING_NOT_FOUND` after the cancellation record commits for the credential's permitted properties. A later create for a recorded reference and property returns `409 BOOKING_CANCELLED`. Production activation remains gated pending partner UAT and certification.
- Dedicated review/plan and verification matrix: KHELOMORE_INTEGRATION.md. README contains local key/test commands. Playo is completed in the next status record; staff UI/manual auth and supervised worker remain later scope.
- Verification: 7 unit checks, 52 full integration checks, and an independent 17-test KheloMore suite passed. Latest dedicated availability p95/p99: 117.6/124.8 ms over 100 calls at 10 rps; successful mutation p95: 63.2 ms. Local evidence only; actual VPS and partner certification remain pending.

## Implementation status: Playo v2

- User selected both flows: first property reservations, second test property direct. User accepted 300-second hold and one native slot for omitted endTime only in local tests; sandbox settings must be explicit and production remains gated.
- Seven inbound routes use `/integrations/playo/v1` with scoped venue/sport/court mappings, Playo envelopes and shared per-entry booking identities.
- Mapping is metadata-only and transactional. Repeated refunds/maps preserve original facts; conflicting targets/amounts fail. Order cancellation also frees confirmed allocations. Generic contacts remain unverified.
- Shared per-credential SQL rate guard preserves KheloMore behavior. Dedicated Playo harness records unconfirmed HTTP/expiry/retry/time/money policies and partner follow-ups.
- Tests: 9 units passed; full PostgreSQL/API suite passed 71 tests (19 Playo cases plus existing 52). Latest full-run Playo availability p95/p99 209.3/240.9 ms over 100 reads at 10 rps; successful mutation p95 78.1 ms over 45 calls. Local measurements, not a Playo SLA or GoDaddy benchmark.
- Remaining: partner certification/go-live choices, supervised outbox/expiry worker, staff auth/manual operations, Bauhaus-inspired UI and VPS deployment.

## Security/load assessment status

- Completed isolated 100-rps read profiles for both providers/mixed keys, wrong-secret pressure and a 100-request competing booking race. Five groups passed; no observed 5xx/timeouts or tested access-control bypass.
- Fixed repeated scrypt CPU bottleneck for CSPRNG-generated API secrets with a salted/domain-separated constant-time fast verifier, retained legacy scrypt upgrade, database revocation checks and bounded 16-request auth admission. Added no-store/nosniff/frame/referrer headers.
- Ten-key 100-rps samples: 500/500 success each; availability p95 around 25–27 ms after fix. One-key excess traffic correctly returns 429. Nine units and 72 normal integration tests passed.
- Migration 007 not yet applied to the user's stopped development database; apply while PostgreSQL is running before restarting API. Raw keys are not changed.
- Detailed evidence/limits: SECURITY_LOAD_REPORT.md. These short local tests are not a complete penetration test, deployed VPS benchmark or staff/UI security assessment.

## Documentation discipline (latest)

## Operational backend implementation

- Separate worker implements environment-scoped hold expiry, transactional event projection, five-attempt retry/dead letters, heartbeats and property-configured internal alerts. Current state is checked before projecting delayed events; confirmed inventory is never expired.
- Separate operations keys enforce organization/property/environment scope and read/manage permissions on status, activity, undelivered events, alerts, reconciliation, acknowledgement and audited retry. Views exclude contacts and finance. Staff login and graphical UI remain future work.
- Migrations 008/009 add operational persistence; npm run db:migrate completed against the configured development database. Restart the API to load operational routes and start the worker separately. Linux systemd supervision is prepared as a template; no VPS deployment or external notification channel is configured.
- Verification: strict typecheck, 10 unit tests and all 83 real-PostgreSQL/API tests passed, including 11 operational cases and worker process startup/graceful shutdown.
- See OPERATIONS_HARNESS.md and OPERATIONS_RUNBOOK.md. Local reconciliation cannot prove marketplace payment/refund state; scans cap at 1000 anomalies and suppress automatic resolution when that cap is reached.

Keep current decisions above free of contradictory historical proposals. Root product/design documents remain the detailed baseline. Add meaningful decisions to DECISIONS.md, and update affected module rules when contracts or product scope change.
## Confirmed channel pricing update — 14 October 2026
Walk-ins, KheloMore and Playo require independent owner/admin-configurable weekday/weekend sport/category rates per property. No shared-price default or implicit cross-channel fallback. Preserve provider financial facts, historical receipts, walk-in floors and shared physical inventory. See CHANNEL_PRICING_HARNESS.md for permissions, contract boundaries, migration rules and phased verification. This is confirmed planned work, not implemented channel administration or partner price synchronization.

## Channel pricing implementation — 14 October 2026

Migration 019 and owner/scoped-manager UI/API now configure independent weekday/weekend rates for walk_in, khelomore and playo. Walk-in resolver filters its channel; KheloMore availability resolves current configured channel rates even for previously generated cells. Existing partner payment/replay and allocation semantics remain unchanged. Playo rates are stored locally with an explicit unsynchronized notice because its supplied availability contract has no price field. Earlier pending statements are historical; see CHANNEL_PRICING_RUNBOOK.md for setup, actual contracts, missing-rate behavior and rollback compatibility. Partner production remains gated.

## Manual District bookings — 14 October 2026

District collects payment; staff enters app/email notifications manually. Migration 020, staff entry/register, shared atomic allocation, source-scoped duplicate protection, owner/manager cancellation reasons and versioned reconciliation are implemented. Reports separate manually reported District collections/cancellation value from walk-ins and API-provider collections. No remote synchronization, refund issuance or notification ingestion. Read DISTRICT_MANUAL_HARNESS.md, DISTRICT_MANUAL_PLAN.md and DISTRICT_MANUAL_RUNBOOK.md. Local persistent migration/setup and actual verification status are recorded in the runbook.

## KheloMore currency update — 23 October 2026

Booking creation now defaults omitted payment.currency to INR per user confirmation. Explicit non-INR/null/empty values are rejected. Normalized currency persists in payment facts; existing references and original receipts remain unchanged. No migration or production-gate change.

## KheloMore payload limit — 23 October 2026

User-approved oversized-body behavior is HTTP 400 BAD_REQUEST for KheloMore routes, retaining the 64-KB parser limit. This replaces the misleading 413 INTERNAL_ERROR mapping, preserves other adapters and prevents allocation before oversized input rejection. Disclose size/batch limits at partner onboarding; the supplied draft does not specify a size limit.

## Operating hours administration — 23 October 2026

Owner/assigned manager Courts & hours UI and scoped staff APIs implement per-resource schedules with sport-group bulk selection, native duration and active status. Migration 021 adds before/after audit. Versioned atomic activation preserves historical and unaffected allocations, rejects changed grids with today/future allocation history, requires partner-coordination acknowledgement and invalidates old quotes. No future-dated committed-grid migration or automatic partner notification. Read OPERATING_HOURS_HARNESS.md and OPERATING_HOURS_RUNBOOK.md for actual contracts/safeguards.

## Goods stock — 24 October 2026

User narrowed scope to generic goods purchases/sales; rentals/deposits are deferred. Migration 022 and Stock & goods UI/API implement property/environment-scoped catalog, purchase receipts/costs/supplier invoices, staff sales, reasoned adjustments, durable references, nonnegative balances, owner history and CSV preview/atomic import/export. Receptionists sell/read current stock; owners/managers administer/purchase/import/export. Existing owner reports separate goods sales and purchase acquisition values; no COGS/profit or payment verification. Read GOODS_STOCK_HARNESS.md, GOODS_STOCK_PLAN.md and GOODS_STOCK_RUNBOOK.md for actual contracts, rollout and limitations.


24 October 2026: user confirmed simple goods purchases/sales/stock only. Hide supplier/invoice and technical reference inputs; keep internal retry protection and existing history. No accounting or COGS workflow.

24 October 2026 rental scope update: hourly badminton and table-tennis equipment linked to bookings is now requested. Other sports remain excluded. Charging duration/rounding, consumable balls/shuttlecocks and deposits await clarification; see EQUIPMENT_RENTALS_HARNESS.md. Rentals are planned, not implemented.


24 October 2026 equipment update supersedes earlier rental deferral: badminton/table-tennis items can now be rented against confirmed bookings using booked duration x configured hourly rate x quantity, with manual returns. Balls/shuttlecocks may also be sold via the existing goods flow. Shared available stock prevents selling issued units; no deposits/overtime in this slice. See EQUIPMENT_RENTALS_HARNESS.md and EQUIPMENT_RENTALS_RUNBOOK.md.


Separate goods reports: Reports now contains Purchases, Sales and Rentals views, each with independent date filters, full-period totals, paginated item-level details and separate safe CSV export. Owner/manager only; opening/corrections excluded from purchases/sales, rental charges use IST issue dates and return counts are current status. No migration required. See GOODS_REPORTS_HARNESS.md.


Owner booking diagnostics: local owner BT01 quote succeeds and offline bookings are enabled. Opening another tab rotates session CSRF, making an older tab fail before domain execution. Staff guard now reports CSRF_INVALID separately from STAFF_ORIGIN_MISMATCH and genuine role/property denial. UI refreshes CSRF through the same-origin authenticated endpoint and retries the exact original body once only after explicit CSRF_INVALID; concurrent refreshes share a promise. No automatic retry for origin/permission errors, timeouts or server failures. No weakening of authentication, CSRF or live scope checks; no database migration.


Latest District entry decision: remove the payment-amount input from the staff UI. Migration 024 permits unknown reported amounts (SQL NULL), never fabricated zero. API accepts omitted/null reportedMinor; previously recorded numeric amounts and their retry hashes remain unchanged. Owner register labels unknown amounts as not recorded; reports sum known amounts only and count District bookings lacking amounts. Booking allocation, customer/reference checks, cancellation and reconciliation are unchanged.


Time presentation: calendar row labels, booking cards/details, District register, operating hours and rental booking choices display 12-hour AM/PM. Time-entry controls explicitly select hour/minute/AM-PM independent of OS locale, converting to canonical HH:mm before requests. Noon is 12:00 PM, midnight 12:00 AM (closing midnight remains end of the business day). API contracts, database times, sorting/grid calculations and ordinal dates remain unchanged.

Local first-property configuration updated by owner request: badminton resources badminton-1..4 now display C1..C4 (name and tracking code); stable resource IDs and provider IDs unchanged. Active configuration v3 sets all four to 00:00 opening / 00:00 closing (full day) with 60-minute slots. Existing schedule service applied change after confirming no today/future allocation history; calendar verified 24 cells per court. Other sports and fixture receipts unchanged. This local setup is not external partner coordination or production certification.


Coaching plan setup: user selected Kids Coaching, Beginner Coaching, Intermediate Coaching, Advanced Coaching, Competitive Training and Adult Coaching; all INR500 for exactly 30 days, editable later. No sport inferred or coach/batch/attendance/benefit entitlements added. Migration 025 adds nullable duration_days to plans and immutable transaction snapshots. NULL preserves calendar-month legacy plans/receipts; fixed days use exact date arithmetic. Active renewal extends expiry; expired renewal restarts today. Existing owner approval and recurring price rules remain unchanged. Admin UI chooses exact days or calendar months.

Local UI status demo: 25 October 2026, 4-5 PM C1 booked/C2 blocked/C3 held/C4 available. Hold bounded to one hour for this local demo only; normal partner settings unchanged. Calendar status colours aligned with legend and verified in browser.

Dashboard refinement: remove visible breadcrumb/title, welcome sentence and duplicate date. Retain an accessible hidden Dashboard heading and the date controls. Replace large inventory summary cards with KheloMore, Playo, District and walk-in booking-count cards using provided logos. Count unique confirmed operation IDs per source across the selected property/date; exclude held/blocked cells and deduplicate multi-cell/multi-resource operations. Compact summary keeps confirmed/held/available/maintenance counts; finance remains owner/manager only. Cards follow date/property changes and remain operationally available to receptionists.


## Planned channel availability (manual reopen) ? 25 October 2026

Requirements/design only; no policy implementation or production activation. Read [CHANNEL_AVAILABILITY_REQUIREMENTS.md](CHANNEL_AVAILABILITY_REQUIREMENTS.md), [CHANNEL_AVAILABILITY_HARNESS.md](CHANNEL_AVAILABILITY_HARNESS.md) and [implementation plan](CHANNEL_AVAILABILITY_IMPLEMENTATION_PLAN.md). User confirmed configurable Playo/KheloMore new-sales closure and manual date/time-specific reopening, District manual checklist, walk-ins unchanged, and honouring existing valid holds until original expiry. Keep physical inventory/blocks separate, preserve receipts/cleanup/finance and existing pricing/hours/mappings. KheloMore commercial-closure status/ownership and post-cancel behavior plus Playo error/freshness semantics require explicit partner UAT; do not claim the supplied contracts already define them.

My transactions implemented: own-actor goods sales/rental history (incl returned), date filters, explicit unknown legacy payments and net collection balances. No purchase costs or other staff transaction history exposed; existing property-wide outstanding return operations retained. Read MY_TRANSACTIONS_HARNESS.md. Backend/UI builds and real PostgreSQL goods10/10 passed, browser view checked at360/390/768/1366px with mocked data. New API route requires restart of existing local process.

Booking register implemented: Bookings sidebar offers service-date/court/source/status/reference filters, bounded paging and operational details for assigned-property staff. Read BOOKING_REGISTER_HARNESS.md. Whole-operation property/environment scoping excludes mixed-property groups; stale holds display expired; no finance/customer metadata. Builds passed; real PostgreSQL recent-bookings suite4/4; browser filter/paging/modal checks at360/390/768/1366px passed with mocked list responses. Existing local backend requires restart to expose new routes.

Partner developer handoff documents created under docs/partners: README, KHELOMORE_API.md (six endpoints) and PLAYO_API.md (seven endpoints). Provider-only scope, no staff/product-module API content or live credentials. Actual host/key/mapping exchange remains onboarding work. Guides distinguish implemented behavior from UAT decisions and retain production gating.25 JSON examples parsed;9 request samples validated against compiled schemas; relative guide links checked. No runtime or wire-contract changes.

Partner-document audience correction: user confirmed internal channel availability/weekend pricing/reopening workflows should not be disclosed in partner API handoff guides. Removed those descriptions from docs/partners/KHELOMORE_API.md and PLAYO_API.md. Retained public availability status/price fields, booking validation, expiry/replay and response contracts. Internal engineering harnesses and runtime logic remain unchanged.

Developer monitor implemented: user confirmed explicitly enabled developer accounts only, with the existing demo owner enabled locally. Server-side DEVELOPER_USER_IDS UUID allowlist, empty/invalid denies; no owner/manager automatic grant. Read-only aggregate CPU/RAM/disk, API process memory/event loop, DB pool/size/probe, worker heartbeat/queue and bounded five-minute route-template request/latency/error metrics. No raw customer/financial/request/secret data. New protected staff developer APIs and sidebar. No migration; existingAPI restart required. Local preview3100 serves current build. See DEVELOPER_MONITOR_RUNBOOK.md for limitations and verification.
