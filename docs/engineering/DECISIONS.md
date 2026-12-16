# Decision record

## Partner activity monitoring

Use process-local counters from matched KheloMore and Playo routes to show observed traffic. Store the last successful booking request time per partner in memory. Keep the existing property permissions for Operations alerts and inventory reconciliation.

## Snooker table prices

Keep the Snooker sport rate as the default and allow explicit weekday and weekend hourly overrides for active 60-minute tables. Use the same resolver for timed sessions, staff quotes and booking confirmation. Version each edit and removal so rate history and open sessions remain traceable. Preserve separate partner channel prices.

## KheloMore cancellation before create

Implement KheloMore's preferred cancellation treatment after an ambiguous booking timeout. Keep the `404 BOOKING_NOT_FOUND` response for an unknown reference and commit a cancellation record before returning it. Scope the record to organization, integration, external reference and each property permitted by the credential. Create checks the record under the same transaction lock before allocation. A matching create returns `409 BOOKING_CANCELLED`. Records contain only reference, scope and recording time and follow booking reference retention. Confirm this behavior in sandbox before production activation.

## 2026-12-06 Partner API URL versions

Use `/integrations/khelomore/v1` and `/integrations/playo/v1` for Play360's first public partner release. Version prefixes are required from the first partner handover. The Playo adapter follows Playo's v2.0 contract. Use a new major URL version for a breaking contract change and agree the transition with the affected partner. Compatible fixes can ship under the current URL.

## Membership reservations by type

Staff reserve a physical calendar slot for a configured membership plan and can add a private note. Store an audited membership reservation alongside a normal inventory block. The shared allocation excludes other bookings without creating a payment or member-level entitlement. District updates remain manual. See [Membership bookings](MEMBERSHIP_BOOKING_PLAN.md).

Same-day bulk reservations use one existing inventory block for the exact selected ranges. Save all ranges together, report conflicting ranges to staff, and keep the gaps free. Release and District acknowledgement apply to the full batch after staff review its slot list.

## 2026-12-05 Timed snooker walk-ins

Start a one-hour session at the point of table handover. Add 30 minutes at half the original hourly rate only when staff extend. Block intersecting native cells in the shared inventory and keep overdue play visible until staff end it. Finalize the charge and optional collection atomically at End play. See [Snooker sessions](SNOOKER_SESSIONS_HARNESS.md).

## 2026-10-12: Financial/booking reporting

Report readonly repeatable snapshots with live owner/manager authorization and property reporting entitlement. Recognize financial facts by IST event dates, completed memberships by approval/completion; exclude pending/rejected activation payments and unconfirmed hold collections. Display walk-in booked/cancellation values separately from membership payments and marketplace-reported collections/refunds; do not infer settlement/cash/refund results. Exclude multi-property totals instead of splitting. CSV is aggregate-only exact decimal formatting. Utilization is current allocations/generated native capacity, not a historical as-of view. No financial mutation or external exports are triggered.

## 2026-10-12: Sport categories and resource tracking

User approved unique sport pricing categories with weekday/weekend amounts and abbreviated resource labels. Retain native-slot basis and configurable Sat/Sun default weekend classification by business date. Append category versions over legacy resource fallback; invalidate uncommitted quote source/version after category activation. Shared resolver validates booking floors and preserves completed receipts. Tracking codes are persisted aliases with unique tenant/property scope and transactional assignment; physical/provider IDs unchanged. Do not guess activation prices or silently combine mixed-duration resources.

## 2026-10-12: Stakeholder HTML dashboard adaptation

Adopt supplied HTML's compact layout and calendar interactions while retaining React/API data and permissions. Preserve native-duration row spans and aggregate contiguous booking ranges. Add owner/manager-only provider configuration projection to staff catalog; omit secrets and distinguish enabled configuration from external connection/certification. Lower booking table uses scheduled operational rows, not fabricated recent customers or revenue. No new write/finance capability introduced.

## 2026-10-12: Reference-style dashboard

User supplied a blue/navy management dashboard reference. Adopt its sidebar/cards/actions and time-row/resource-column schedule rather than the earlier Bauhaus surface. Preserve dynamic native intervals with row spans, resource filtering, real API counts and existing permissions. Quick actions route to implemented workflows. Unsupported revenue/growth/customer metrics are not invented. All 3 browser scenarios and UI production build/typecheck passed.

## 2026-10-12: First React console

Use Vite/React static build served by the existing API origin; hot-reload proxy requires explicit matching STAFF_ORIGIN. Staff catalog exposes scoped names/grids/module switches without rates/contacts. Owner/manager monitoring uses a read-only staff gateway with OperationsReadScope, never fake operations credential IDs or browser service keys. Browser CSRF refresh validates same-origin fetch metadata for GETs without Origin. Demo owner created locally at user request, random password saved privately. Backend and browser suites are isolated; core browser tests use installed Chrome, with explicit unavailable-browser skip semantics.

## 2026-10-12: Core membership backend

Implement property-scoped plans/members/subscriptions and immutable transaction snapshots with staff session authorization and organization serialization. Membership settings are a separately versioned module override so activation does not alter inventory-grid versions. Default disabled. Below-minimum requests remain pending; owner decision rechecks plan/agreement version and commits entitlement/receipt/audit atomically. Approved recurring price survives base increases; owner revisions affect future renewals only. Fully-paid staff facts are required but no gateway/refund effects occur. Month-end addition clamps and expired renewals reset the current validity start. Benefits, quotas, suspension/refunds and UI remain unimplemented.

## Staff calendar and cleanup policy

User confirmed owner/manager-only cancellation and maintenance blocks; receptionists retain calendar/walk-in access. Use current staff/session authorization, shared resource-day locks, operation state locks and transactionally audited events. Only staff-origin operations may be targeted; provider cleanup remains provider-controlled. Disabled modules deny new blocks but preserve release/cancel. Member recurring-price owner changes affect future renewals only; completed snapshots remain immutable. Membership services are still pending.

## Staff quote-to-allocation integration

Inventory operations now have mutually exclusive partner integration or explicit staff property/actor/environment provenance. Staff creation reuses native-cell generation/expansion, occupant expiry, closure checks and resource-day locks; no fake partner is registered. Organization administration lock protects staff authorization/rate version consistency before allocation. Receipt hash includes quote/amount/currency/customer; committed retries precede current quote validation and preserve originals. Immutable snapshots and outbox share allocation commit. Worker/operational reads coalesce partner/staff source environment and preserve nonfinancial projections. Calendar/cancellation/block and membership services remain separate pending tasks.

## Local pricing P1

Keep local walk-in rates as append-only resource versions separate from partner schedule/cell prices. Initial rates are per native slot in tax-inclusive INR minor units; no implicit hourly/per-person multiplication. Admin writes recheck current staff/session authority and serialize organization administration, then append a rate and safe audit atomically. Quotes aggregate validated native ranges, persist immutable pricing facts, expire after five minutes and recheck config/rate versions on retrieval. They reserve no inventory. Staff booking commit snapshots/floors and membership plan pricing remain subsequent integrations.

## Invitation and recovery implementation

Migration 012 introduces purpose/environment-scoped token verifier requests. Authenticated owner/manager issuance returns pending-delivery metadata, not raw secrets. Local-only staff:token CLI writes privately and rotates verifier without extending expiry. Invitation acceptance rechecks issuer authority and refuses existing account passwords; reset is owner-issued for non-owner staff and revokes sessions atomically. Redemption is bounded to four concurrent requests. Production delivery/owner recovery remains pending; no emails sent. Full regression 94/94, units 10/10 and typecheck passed.

## Password/session lifecycle and membership carry-forward

Password changes verify current credentials under organization/user locks and atomically update verifier, revoke every session and audit. Owners revoke same-organization non-owner sessions; staff revoke their own. Browser reload CSRF refresh requires exact configured Origin and session authentication. Audit DTOs omit secrets and restrict managers to managed-property events. Full regression: 92 tests passed, plus 10 units/typecheck.

User confirmed recurring approved membership prices remain after base increases until changed by owner. Calendar-month/member-rate setup and fully paid activation are recorded as interpretation of the user's yes; actual plan data still required. Invitation/reset and pricing/booking/membership transactions are not implemented in this slice.

## Staff assignment lifecycle

S1.1/S1.2 uses user accessVersion for optimistic editing; assignment mutations revoke all target sessions and audit old/new roles atomically. Organization-row locking serializes administrative access changes, with actor/session/role rechecks inside the transaction; booking allocation does not acquire this administration lock. Managers receive only managed-property assignment projections and cannot change owners, themselves or manager assignments. Shared dynamic property data is retained; no per-property application/database fork. Migration 011 preserves existing users and history.

## Staff authentication slice and membership approval update

User confirmed below-base membership pricing requires initial owner approval and the approved amount carries forward for subsequent monthly renewals. Walk-in floors remain mandatory. Approval is not implemented yet. First S1 slice adds adaptive-scrypt staff passwords, opaque revocable environment-scoped sessions, exact-origin/CSRF browser write checks, bounded login, owner bootstrap, scoped manager/receptionist provisioning and owner deactivation. Direct provisioning is delivered; invitations/reset and assignment editing remain pending. No staff UI or membership transaction endpoints are implied.

## 2026-10-11: Staff pricing and membership scope supersession

Confirmed by user: receptionist sees applicable owner/admin-configured walk-in and membership base prices, may enter equal/higher amounts, confirms walk-ins directly and sells/enrols/renews customer memberships. Reject below-base amounts server-side; no optional bypass switch. Reports and unrestricted historical finance remain owner/manager access. Active renewals extend current expiry; expired renewals restart from renewal date. This supersedes hidden configured rates, unrestricted manual entry and deferring all memberships. Memberships remain disabled until implemented. Duration/benefit/suspension/payment details still need defined policy. Detailed plan: STAFF_MEMBERSHIP_HARNESS.md; affects product/architecture, staff identity, pricing, memberships, finance and admin instructions.

Record new decisions as: date; decision; status (confirmed/proposed); reason; consequences; affected files. Avoid recording secrets.

## 2026-10-11: Current baseline

- Confirmed: organization/property/resource hierarchy and shared PostgreSQL for the initial product.
- Confirmed: first property uses managed inventory; resource catalog/settings are dynamic.
- Confirmed: receptionist may enter new manual price and confirm without approval; prior manager-finalization proposal is superseded.
- Confirmed: GoDaddy VPS provider; machine size remains proposed pending tests/purchase.
- Proposed: Playo order flow development baseline; production selection requires partner agreement.
- Proposed: memberships and real external inventory connectors are later deliveries.

## 2026-10-11: Integration foundation implementation

- Confirmed implementation order from user: foundation, shared inventory, KheloMore, Playo, integration verification, then staff UI and deployment.
- Implementation choice: Node 24 LTS/NestJS 12, explicit pg transactions/SQL migrations, TypeScript 5.9 and a single root package/lockfile. Planned apps/packages directories retain module boundaries without premature published packages.
- Foundation catalog routes are named /foundation rather than impersonating unimplemented partner endpoints. Adapter manifests separate declared operations from implemented/certified operations and refuse unsupported activation.
- Keys use random selector/secret plus salted scrypt verifier, explicit integration/property permissions and environment checks. CLI writes raw key only to an exclusive ignored local artifact; DB stores verifier only.
- Dev-only embedded PostgreSQL runner supplies real database verification where Docker is unavailable. Normal local/CI PostgreSQL setup remains Compose/service based. No OS user creation or automatic data deletion.

## 2026-10-11: Managed inventory stage

- Resource-day advisory locks serialize writes and safe cell creation; unique active allocations and interval exclusion constraints provide database protection. Unrelated resource-days are not globally serialized.
- Ordinary primary calendar reads avoid allocation locks once generated; generation fallback and cleanup still use transactions.
- Canonical hold/booking batch APIs store durable IDs/range fingerprints and state. Terminal replay never reallocates cancelled inventory; mixed terminal/fresh requests fail atomically.
- Require an explicit Playo hold policy for production. KheloMore's unknown cancellation behavior is covered by the cancellation-before-create decision above. Validate terminal replay during partner UAT.
- Blocks are indivisible per original range but partial across a batch. This conservative multi-cell interpretation remains to be confirmed with KheloMore before certification.
- Staff mutation HTTP endpoints are deferred to staff authentication/operations scope. Current availability is a provider-scoped foundation endpoint, not a certified marketplace response.

## 2026-10-11: KheloMore adapter

- Dedicated harness captures the supplied draft, staged implementation plan, reliability rules and production ambiguities. Inbound API only; no outbound refund/status endpoint invented.
- Venue mapping table removes ambiguity; shared core stores original wire receipts/customer metadata atomically, not in a second post-commit adapter transaction.
- Opaque external IDs map to physical resource inventory. Read/write partner permissions remain distinct from staff financial permissions.
- SQL-backed per-credential 20 requests/second limit is shared across processes. Managed transactions get an 8-second SQL budget with shrinking statement/lock deadlines; no HTTP timeout races against an uncancelled commit.
- Lost-response/disconnect recovery uses durable replay/cancel. Cancelled replay rejects with a documented provisional extension. Production is disabled pending certification and agreement of unresolved semantics.

## 2026-10-11: Playo adapter

- User approved both documented flows and local-only 300-second hold/native-slot omission handling. Production defaults remain unconfirmed.
- Separate scoped external order/booking/Playo booking identities; resolve opaque request IDs through the database rather than parsing generated prefixes.
- Generic transaction hooks commit identities/customer/payment and refund receipts alongside allocation transitions; KheloMore regressions remain passing.
- Sport mappings default to explicit configured sport names locally; numeric IDs in examples are not assumed authoritative. Unsafe direct integer IDs, nonzero-second slots and ticketing are rejected.
- Shared SQL-backed rate/auth guard; provisional Playo HTTP statuses and latency targets are documented for partner acceptance. No external status/refund service assumed.

## 2026-10-11: Security/load hardening

- Targeted isolated 100-rps assessment found authentication hashing, not booking writes, was the principal measured bottleneck.
- Fast verifier applies only to server-generated 256-bit random API keys. Preserve salted scrypt legacy fallback/lazy upgrade, constant-time compare and per-request database authorization; no raw-secret cache. Staff passwords must remain password-hardened.
- Per-process auth admission cap and API no-store/content/frame/referrer headers added. Shared per-key quota remains 20 rps; 100 successful read rps is demonstrated with ten keys locally, not promised for one key or a purchased VPS.
# Operational worker and monitoring

Use PostgreSQL outbox row locks and per-event savepoints for atomic idempotent property activity. Failed events retry with bounded backoff and enter dead letter after five attempts. Recover savepoints before applying transaction timeout settings. Expiry shares resource-day locks with inventory writes and filters by runtime environment.

Until staff authentication is implemented, protected operational APIs use independent CSPRNG operations credentials with scoped read/manage permissions. They never accept partner keys or expose financial/customer payloads. Alerts remain internal; external delivery and deployed supervision require later configuration. Reconciliation diagnoses local ownership only and does not automatically repair bookings or infer partner refunds.

## Confirmed channel pricing update — 14 October 2026
Walk-ins, KheloMore and Playo require independent owner/admin-configurable weekday/weekend sport/category rates per property. No shared-price default or implicit cross-channel fallback. Preserve provider financial facts, historical receipts, walk-in floors and shared physical inventory. See CHANNEL_PRICING_HARNESS.md for permissions, contract boundaries, migration rules and phased verification. This is confirmed planned work, not implemented channel administration or partner price synchronization.

## Channel pricing implementation — 14 October 2026

Migration 019 and owner/scoped-manager UI/API now configure independent weekday/weekend rates for walk_in, khelomore and playo. Walk-in resolver filters its channel; KheloMore availability resolves current configured channel rates even for previously generated cells. Existing partner payment/replay and allocation semantics remain unchanged. Playo rates are stored locally with an explicit unsynchronized notice because its supplied availability contract has no price field. Earlier pending statements are historical; see CHANNEL_PRICING_RUNBOOK.md for setup, actual contracts, missing-rate behavior and rollback compatibility. Partner production remains gated.

## Manual District bookings — 14 October 2026

District collects payment; staff enters app/email notifications manually. Migration 020, staff entry/register, shared atomic allocation, source-scoped duplicate protection, owner/manager cancellation reasons and versioned reconciliation are implemented. Reports separate manually reported District collections/cancellation value from walk-ins and API-provider collections. No remote synchronization, refund issuance or notification ingestion. Read DISTRICT_MANUAL_HARNESS.md, DISTRICT_MANUAL_PLAN.md and DISTRICT_MANUAL_RUNBOOK.md. Local persistent migration/setup and actual verification status are recorded in the runbook.

## 23 October 2026: KheloMore omitted currency

User confirmed payment.currency may be omitted; normalize omission to INR at the adapter schema boundary. Explicit INR stays valid; null, empty and unsupported currencies remain invalid. Persist normalized INR and preserve original receipt/idempotency behavior. This is a user-authorized implementation interpretation of the INR-only draft, not external partner certification.

## 23 October 2026: KheloMore oversized requests

User selected HTTP 400 BAD_REQUEST for rejected oversized KheloMore JSON bodies, using an existing documented status/code pair. Keep the 64-KB parser limit and disclose it at onboarding; this size-specific interpretation is not an explicit requirement of the supplied draft. Do not alter other adapters or weaken atomic booking semantics.

## Operating hours administration — 23 October 2026

Owner/assigned manager Courts & hours UI and scoped staff APIs implement per-resource schedules with sport-group bulk selection, native duration and active status. Migration 021 adds before/after audit. Versioned atomic activation preserves historical and unaffected allocations, rejects changed grids with today/future allocation history, requires partner-coordination acknowledgement and invalidates old quotes. No future-dated committed-grid migration or automatic partner notification. Read OPERATING_HOURS_HARNESS.md and OPERATING_HOURS_RUNBOOK.md for actual contracts/safeguards.

## Goods stock — 24 October 2026

User narrowed scope to generic goods purchases/sales; rentals/deposits are deferred. Migration 022 and Stock & goods UI/API implement property/environment-scoped catalog, purchase receipts/costs/supplier invoices, staff sales, reasoned adjustments, durable references, nonnegative balances, owner history and CSV preview/atomic import/export. Receptionists sell/read current stock; owners/managers administer/purchase/import/export. Existing owner reports separate goods sales and purchase acquisition values; no COGS/profit or payment verification. Read GOODS_STOCK_HARNESS.md, GOODS_STOCK_PLAN.md and GOODS_STOCK_RUNBOOK.md for actual contracts, rollout and limitations.


24 October 2026: user confirmed simple goods purchases/sales/stock only. Hide supplier/invoice and technical reference inputs; keep internal retry protection and existing history. No accounting or COGS workflow.


24 October 2026 equipment update supersedes earlier rental deferral: badminton/table-tennis items can now be rented against confirmed bookings using booked duration x configured hourly rate x quantity, with manual returns. Balls/shuttlecocks may also be sold via the existing goods flow. Shared available stock prevents selling issued units; no deposits/overtime in this slice. See EQUIPMENT_RENTALS_HARNESS.md and EQUIPMENT_RENTALS_RUNBOOK.md.

Staff mutation recovery: distinguish pre-domain CSRF_INVALID and STAFF_ORIGIN_MISMATCH from role denial. Only explicit stale-CSRF rejection permits one exact-body client retry after authenticated same-origin token refresh. Authentication, origin matching and live permissions remain mandatory; no mutation replay for generic 403/network errors.


Latest District entry decision: remove the payment-amount input from the staff UI. Migration 024 permits unknown reported amounts (SQL NULL), never fabricated zero. API accepts omitted/null reportedMinor; previously recorded numeric amounts and their retry hashes remain unchanged. Owner register labels unknown amounts as not recorded; reports sum known amounts only and count District bookings lacking amounts. Booking allocation, customer/reference checks, cancellation and reconciliation are unchanged.

UI time preference: display 12-hour AM/PM and explicit AM/PM input selectors. Keep canonical 24-hour HH:mm API/database/grid values. No timezone conversion for local wall-clock slot strings; timestamp displays use Asia/Kolkata. Midnight remains 12:00 AM, and closing midnight refers to the end of the business date.


Coaching plan setup: user selected Kids Coaching, Beginner Coaching, Intermediate Coaching, Advanced Coaching, Competitive Training and Adult Coaching; all INR500 for exactly 30 days, editable later. No sport inferred or coach/batch/attendance/benefit entitlements added. Migration 025 adds nullable duration_days to plans and immutable transaction snapshots. NULL preserves calendar-month legacy plans/receipts; fixed days use exact date arithmetic. Active renewal extends expiry; expired renewal restarts today. Existing owner approval and recurring price rules remain unchanged. Admin UI chooses exact days or calendar months.

Dashboard booking counters use the existing scoped staff calendar projection. Count distinct confirmed operation IDs per source, not native cells or held reservations. No new finance access or provider calls are needed. Visible dashboard breadcrumb/welcome/duplicate date are removed; source cards are operational for every authorized staff role.


## Planned channel availability (manual reopen) ? 25 October 2026

Requirements/design only; no policy implementation or production activation. Read [CHANNEL_AVAILABILITY_REQUIREMENTS.md](CHANNEL_AVAILABILITY_REQUIREMENTS.md), [CHANNEL_AVAILABILITY_HARNESS.md](CHANNEL_AVAILABILITY_HARNESS.md) and [implementation plan](CHANNEL_AVAILABILITY_IMPLEMENTATION_PLAN.md). User confirmed configurable Playo/KheloMore new-sales closure and manual date/time-specific reopening, District manual checklist, walk-ins unchanged, and honouring existing valid holds until original expiry. Keep physical inventory/blocks separate, preserve receipts/cleanup/finance and existing pricing/hours/mappings. KheloMore commercial-closure status/ownership and post-cancel behavior plus Playo error/freshness semantics require explicit partner UAT; do not claim the supplied contracts already define them.

## Staff activity attribution (25 October 2026)

Owner/manager reports derive original staff attribution from persisted operation/requester/transaction IDs; rental returns use their own actors. Do not infer actors from the current login or later current state. Immutable goods receipt balanceAfter represents stock at action time and remains distinct from current balance. Membership receipts gain nullable environment provenance; new commands tag it, unknown legacy receipts remain untouched and are explicitly excluded from environment-specific staff reporting. Action timestamps in IST drive staff report dates, unlike backdated goods business dates or completion-date financial aggregate reports. Bounded repeatable-read reports and CSV never initiate financial effects.

## Partner cancellation booking values (25 October 2026)

User confirms no property earnings for cancelled KheloMore/Playo bookings. Keep immutable original collections and separate Playo refund facts; do not zero receipts or derive property adjustments from customer refunds. Confirmation-cohort gross/cancelled/remaining values use Playo booking price and KheloMore total payment (the contract supplies no separate gross price). All cancelled confirmed bookings contribute zero remaining value. Later cancellations update the current cohort view; it is not an as-of month-close balance. Independent event-dated cancellation adjustments preserve cross-month movements and may produce negative monthly net movement. Booking detail retains confirmation/cancellation dates for traceability. Missing value snapshots are excluded and counted; no allocation/cancellation wire contract, fee or settlement behavior changes.

## Property payment register (25 October 2026)

Separate immutable charge facts from collection/refund/correction receipts. Track Cash/UPI/split per source ID with durable references and integer paise; do not infer collection from a booking amount. Activation windows preserve unknown historical methods and disable/re-enable gaps. Membership split/receipt and request/entitlement commit atomically; pending below-base money is not active membership and rejection creates explicit refund due. Full original method bounds protect refunds/reversals; prepaid partners excluded. Corrections retain acting manager but affect the original collector balance; actual cash refunds affect the person paying out. Daily closings are versioned, current-day only, lock affected collector entries and allow manager reopening before handover acknowledgement. Opening float is manual and automatic carry-forward/expenses/multiple shifts are deferred. Manual UPI statement checks never claim provider verification.

## Calendar channel restriction overlay (29 October 2026)

Display published sales-policy closures separately from physical booking state. Read-only staff projection uses canonical salesAllowed, actual same-environment provider mappings and revision-bound District acknowledgements. Purple badges and popup reasons do not allocate/block inventory or prevent a valid walk-in. District pending manual closure/reopening is distinct from staff-marked closure and never claims external verification. Show loading/errors; replace stale date/property results; refresh with the calendar.

## Dashboard recent bookings (30 October 2026)

Replace the selected-date Scheduled Bookings summary with latest8 confirmation records across service dates for the selected property. First confirmation timestamp is stable on retries; legacy direct bookings fall back to creation time. Current cancellation remains visible, unconfirmed holds and maintenance excluded. Keep names/contacts/payment payloads out of the shared staff projection and exclude mixed-property operations. Calendar/date navigation does not filter away the recent list; Show court navigates current/future dates only.

## Personal goods and rental history
Staff get a read-only actor-scoped My transactions screen without a general finance/history grant. The actor comes from the session; filtering another staff member is unsupported. Rental issue ownership is distinct from return handling: completed own issues remain visible, and the operational property-wide outstanding list remains shared. Unknown legacy payment method/balance is not labelled unpaid. Collections net payments include later corrections and refunds against that source, without exposing other staff identities or bank references.

## Searchable staff booking register
Provide operational property-wide history to assigned staff without granting financial report access. Filter by service slot date and court within the same slot; details show all slots of the matching operation. Exclude mixed-property groups rather than expose foreign slots. Read-only expired-hold projection uses current expiry without changing allocations. Reference search is literal, case-insensitive, and page size bounded. No contact/payment data in list or popup.

## Partner references in the staff register
Do not call a Playo order ID its booking ID. Project the optional mapped Playo booking ID separately; retain Play360 external order/booking IDs and canonical record ID with distinct labels. KheloMore km_booking_ref is its supplied booking reference, not an invented separate order identity. District reference accuracy depends on manual entry and remains unverified. Search all stored supported identities without exposing provider metadata or contacts.

## Explicit developer monitoring access -6 November2026
User confirmed host-wide infrastructure metrics must be restricted to explicitly enabled developer accounts. Use a server-managed staff UUID allowlist, not property ownership/manager privileges or a frontend key. Developer monitoring has aggregate host/process/database/environment visibility across properties but no customer/finance payloads or shell/control actions. Rolling in-memory route-template metrics are bounded and reset on restart; API outage, backups, TLS expiry and external alerting require independent tooling. Existing demo owner was explicitly authorized for local access only.

## Direct staff creation without email - 25 November 2026

For a small property team without configured invitation delivery, the Staff UI uses the existing authenticated `POST /staff/users` provisioning endpoint. It requires a twice-entered 12–128-character temporary password; the browser clears it after success and the API hashes it, atomically creates the property assignment and writes its audit event. Owners can create managers/receptionists, while managers remain limited server-side to receptionists at their managed property. Additional owners remain outside ordinary UI lifecycle, and Operator is not yet represented in the persisted staff-role model; neither is falsely offered by the UI.
## Booking item shortcut - 26 November 2026

Use an in-dialog single-item sale/rental flow instead of redirecting staff to Stock & goods and losing booking context. Display every active property item; do not infer recommendations from the selected sport. Existing APIs remain the policy authority: sale is current-business-date stock activity, rental requires the current configured rate and compatible confirmed booking. Keep stock purchases/imports/rate configuration, rentals register/returns and any future multi-line cart on their existing/dedicated screens.
