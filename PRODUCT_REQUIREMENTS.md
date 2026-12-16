# Play360 product requirements

Refined: 11 October 2026. Status: pre-implementation baseline based on the clarified product direction.

## 1. Product definition

Play360 is a configurable integration application for sports properties. Launch with one property using Playo and KheloMore, then onboard additional properties using the same application and database schema. Each property chooses supported modules, operating policies, enabled providers and its inventory authority.

Configuration must handle normal property differences without a separate code fork. New provider protocols and genuinely new business capabilities require development and certification; adding another property using existing capabilities requires onboarding and configuration.

Confirmed direction:

- One property is the first production customer.
- Additional properties are future customers of the product.
- Inventory, offline booking, membership and other operational capabilities must be independently configurable where their dependencies allow.
- Playo and KheloMore are the initial integrations; the architecture must support additional API providers.
- Resources, inventory setup and offline workflows belong to the onboarded property.

First-property clarification: there is no existing booking software. Use Play360-managed inventory and provide manual/walk-in booking with staff-entered pricing. Sports, courts/turfs, grids, hours and prices must be configurable through the application rather than hardcoded. Existing future bookings recorded outside software still need to be checked during onboarding.

Other proposed defaults: exclusive-use courts and INR/IST where compatible with provider contracts. Customer membership sale/renewal is now initial-release development scope, optional per property and disabled until implemented. Actual resource names, operating settings, rates and plan definitions remain onboarding data.

## 2. Ownership and tenancy

Use `organization -> property -> resource`:

- An organization is the customer account and security tenant; it may own multiple properties.
- A property is a sports location with its own inventory, policies, module configuration and integration instances.
- A resource is one physical bookable unit, such as a court, turf or lane. Different sports using the same physical space share inventory.
- Existing architecture terminology `venue` means `property`; keep partner API `venue_id`/`venueId` fields unchanged.
- Staff accounts have organization and property roles. Organization-wide users may access explicitly assigned properties; property staff do not gain access to another property automatically.
- Credentials, external IDs, customer/member data, bookings, reports, background jobs and audit records are scoped to their owning organization/property.

The platform operator onboards customers and manages product capabilities. Property administrators configure their assigned properties and staff. Property staff operate permitted bookings and blocks. Provider credentials access only the properties/resources explicitly mapped to their integration.

### Staff roles and financial visibility

Latest confirmed clarification: receptionists see applicable configured walk-in and membership prices, confirm walk-ins directly, sell new memberships and renew memberships. Owner/admin defines base prices; receptionist transaction amounts must be equal to or above the applicable minimum, validated on the server. Financial reports and unrestricted historical financial data remain owner/property-manager access. Read docs/engineering/STAFF_MEMBERSHIP_HARNESS.md for the detailed rules and phased plan. Operator permissions are unchanged.

| Action | Owner | Property manager | Receptionist | Operator |
|---|---|---|---|---|
| View booking schedule and necessary customer details | Assigned organization properties | Assigned properties | Assigned properties | Assigned operational scope |
| View applicable configured walk-in/member prices | Yes | Yes, assigned properties | Yes, assigned properties | No |
| View unrestricted payments and financial reports | Yes | Yes, assigned properties | No | No |
| Enter price for a new manual/walk-in booking | Yes | Yes | At or above configured minimum, audited | No |
| Sell/enrol and renew customer memberships | Yes | Yes, assigned properties | Yes, at or above plan minimum | No |
| Edit existing prices or enter payment amounts | Yes | Yes, with audit | No | No |
| Configure rates and operating policies | Yes | Yes, assigned properties | No | No |
| Request manual/walk-in bookings | Yes | Yes | Yes | Yes, if assigned |
| Confirm priced manual/walk-in booking | Yes | Yes | Yes, without approval | No |
| Cancel local bookings | Yes | Yes, policy-controlled | Request only | Request only |
| Check in customers | Yes | Yes | Yes | Yes |
| Create staff maintenance blocks | Yes | Yes | Request only | Request only |
| Manage staff roles | Yes | Receptionist/operator roles only within assigned properties | No | No |
| Configure/activate providers and credentials | Owner approval; platform performs technical setup | View non-secret status/mappings; request changes | No | No |

Confirmed receptionist pricing/sale/renewal rights supersede earlier restrictions. Cancellation/block permissions remain proposed defaults. Owners grant manager assignments; managers cannot promote themselves/others to owner. Customer financial views are excluded from ordinary platform-support access. Provider service credentials still receive/send financial fields mandated by their API contracts; this is not receptionist access.

Receptionists enter resource, time, customer details and agreed price, then confirm directly through the shared allocation transaction. Persist price, actor, source and creation time; reject inventory conflicts atomically. Manual requests from operators, if enabled, still require an authorized user to enter the price and confirm. Pending requests do not allocate inventory by default and remain distinct from confirmed bookings.

Enforce separate permissions for applicable price quotes, new transaction price entry, membership sale/renewal, financial record editing and financial reports. Receptionists may see the applicable base and charged amount for their current transaction; general finance access remains denied. Project unrestricted historical financial fields out of calendars, details, exports, audits, notifications and events. Refunds and completed-price edits remain owner/manager actions. Operator sessions do not inherit receptionist price permissions.

Cross-property member benefits are not implied by shared organization ownership. They require an explicit supported policy. Initially, memberships are property-scoped.

## 3. Property configuration

| Configuration area | Property-specific settings | Guardrails |
|---|---|---|
| Identity | Name, address, contact, timezone, currency | Provider compatibility is checked before activation |
| Resources | Courts, sports, active dates, grid duration, daily hours | One physical space has one conflict domain |
| Calendar | Holidays, closures, advance booking horizon, exceptional hours | Preserve future allocations and native grid consistency |
| Modules | Offline booking, staff blocks, memberships, reporting | Server validates dependencies and enforces disabled features |
| Inventory authority | Play360-managed or external-property-system | Exactly one authoritative allocation path per property in the first release |
| Providers | Enabled integration instances, credentials, mappings, supported flow | Only certified adapters/capabilities may be enabled |
| Pricing | Rates, overrides, taxes, local discounts | Cannot override mandatory partner price behavior |
| Offline operations | Staff roles, booking source, payment-record requirement, cancellation policy | Use the authoritative allocation path; retain audit history |
| Memberships | Plans, eligibility, validity, benefits, usage limits | Local policy only unless provider supports member treatment explicitly |
| Operations | Contacts, notification settings, retention, integration status | Secrets stored separately from configuration |

Implement typed, schema-validated configuration with safe defaults and a version number. Keep core searchable settings in relational fields; use validated structured configuration for adapter-specific options. Do not build an arbitrary scripting/rules engine for the first property.

Configuration lifecycle: `draft -> validated -> active -> superseded`. Record who changed it, when, and its effective time. Bookings and holds retain the policy/configuration version used for their creation. Activation must not silently rewrite existing bookings or prices.

Use organization defaults with explicit property overrides for supported settings; resolve and validate a complete effective configuration at activation. Provider contract constraints always apply. Staff authorization, product entitlement and a property's enabled module are separate checks; a feature toggle alone grants no access.

Disabling a module prevents new applicable operations but preserves necessary read/cancel/release/expiry operations for existing records. Disabling offline bookings cannot release offline allocations. Disabling membership sales cannot delete active member entitlements. Inventory authority changes require a migration procedure, not a live toggle.

## 4. Inventory authority and offline bookings

### Mode A: Play360-managed inventory

Play360 owns authoritative allocation for the property. Provider bookings, staff walk-ins, phone bookings, maintenance blocks and supported membership bookings use one transactional engine.

The offline booking module is optional. When enabled, property staff create bookings in Play360, record source and collection facts, and cancel under the property's allowed policy. Offline means booking originated outside a marketplace; it does not mean bookings can safely be confirmed without connectivity.

When offline booking is disabled, existing offline bookings remain managed, while new staff-originated bookings are rejected. Provider booking remains available if enabled. A minimal inventory catalog and allocation engine are mandatory for managed mode even if advanced inventory-management screens are disabled.

### Mode B: External property-system inventory

A property's existing booking system owns inventory and offline bookings. Play360 translates provider operations to a dedicated inventory connector. Staff use the external system for authoritative offline writes unless a certified connector supports writes initiated through Play360.

The connector must provide atomic exclusive allocation, all-or-nothing batches where required, durable external identity, safe retries/cancellation, native slot mapping and sufficiently fresh read-after-write availability. If those capabilities cannot satisfy a provider contract, do not activate that provider/property combination.

Play360 stores mappings, operation receipts, audit and integration state; local copies of availability are non-authoritative. Local database transactions cannot make remote calls atomic. Remote timeout recovery must use durable operation state, connector status/retry capabilities and a documented reconciliation procedure.

Periodic imports alone do not make two independently writable inventories safe. The initial release implements managed mode and the connector interface; an actual external connector is a separately estimated phase once a target property's API is available. If the first property needs external mode, revise the critical path before implementation.

### Timed snooker walk-ins

Staff can start a timed session on a configured snooker or pool table when play begins. The minimum charge covers 60 minutes from that start. Each staff-approved extension adds 30 minutes at half the hourly rate recorded at the start. Start and extension must fit the table’s operating hours and respect inventory already booked, held or blocked. End play releases the table and finalizes the walk-in charge. Advance bookings continue to use the configured calendar grid.

Owners and assigned managers can set weekday and weekend hourly walk-in prices for an individual Snooker table configured with 60-minute slots. The table override applies to timed play and regular staff bookings for Snooker. Tables without an override use the Snooker sport rate or the existing legacy fallback. Removing an override restores that lookup. Open sessions and completed bookings keep their recorded rates.

## 5. Optional membership module

### Pricing clarification for the initial property

Providers handle customer-facing marketplace pricing and collection, but the supplied contracts still require Play360 to retain pricing data and, for KheloMore, expose a configured slot rate.

| Channel | Incoming pricing fields | Play360 responsibility |
|---|---|---|
| Playo order/direct booking | Per-entry `price` and `paidAtPlayo`; optional direct-create `clubDiscount` | Preserve these separately as provider-supplied amounts; do not infer discounts or settlement from their difference |
| KheloMore booking | Booking-level `payment.amount`, collected by KheloMore | Preserve total collected; do not invent per-slot collected amounts when only a total is supplied |
| KheloMore availability | Play360 sends `price` for every available slot | Configure a valid tax-inclusive INR slot rate; provider-managed selling prices do not remove this requirement |
| Manual/walk-in booking | Staff enters final transaction price | Require configured applicable base; receptionist amount cannot be below it; snapshot and audit |

These are incoming booking **request** fields: providers call Play360. The supplied Playo availability response has no price field. Neither contract provides a general API for Play360 to fetch the providers' current selling prices. Pricing-source ownership and any provider price synchronization must be agreed during onboarding; do not assume a sync capability exists.

Configure base/time/day rates and dated overrides per resource, with optional channel-specific rates if required. KheloMore-enabled available slots must have a valid configured rate before being exposed as bookable. Keep final local booking price, provider-reported price, amount collected and refunds separate; marketplace collection is not the property's settlement amount.

Owner/admin configures base rates before receptionist sales. Receptionists see the applicable quote, enter an amount equal to or above it and confirm directly without approval. Missing rates reject the applicable sale; stale rates require refresh. Operators retain request-only access. Store minimum, final amount, currency, effective configuration version and actor as immutable snapshots. Audit price entries; later completed-price edits require owner/manager permission and a reason. Recording payments does not imply payment-gateway integration. Provider amounts retain their separate contract rules.

KheloMore expressly prohibits rejecting an otherwise valid booking due to a mismatch between the configured rate and `payment.amount`. Record the difference for reconciliation. Playo mismatch handling must follow its agreed contract. Never collect marketplace-paid charges a second time as part of check-in.

### Membership scope

Latest confirmed exception: receptionist may request a below-base membership amount, but sale/renewal completes only after owner approval. The approved amount carries forward for that customer and same membership plan on subsequent monthly renewals without repeated approval; further reductions require fresh approval. Walk-in minimums remain mandatory. This supersedes earlier blanket membership minimum rules in this document. Snapshot approval actor, base/requested/approved amounts and effective date; do not create active entitlements while awaiting approval.

Membership is a customer business feature, separate from staff organization membership used for permissions.

Implement plans, member accounts, sales and renewal entitlements as initial-release scope. Receptionists may enrol/sell and renew at or above the owner-configured plan price. Active renewals extend from current expiry; expired renewals start from renewal date in the property timezone. Enable per property only after implementation and verification. Plan duration, actual benefits, suspension rules, tax/payment policy and usage limits still require configuration or clarification; do not invent them.

Proposed initial membership behavior when delivered:

- Property-scoped plans and member entitlements, with explicit start/end dates and active/suspended/expired states.
- Configured booking eligibility, local member rates, permitted resources and usage limits.
- Usage reservation/consumption and reversal coordinated with the booking lifecycle; concurrent calls cannot exceed a benefit limit.
- Member bookings use the same physical inventory as marketplaces and offline bookings.
- Configuration controls applicable local channels. Do not apply member prices or restrictions to Playo/KheloMore requests unless their contracts explicitly support that behavior.
- Preserve benefit and pricing snapshots; changing a plan does not silently change existing bookings.

Online membership payments, auto-renewal, shared organization benefits and refund policies require separately scoped requirements. Initial delivery now includes local sale/renewal workflows, with details and acceptance gates in docs/engineering/STAFF_MEMBERSHIP_HARNESS.md. Keep the module disabled until complete.

## 6. Extensible providers and inventory connectors

Keep two extension types distinct:

1. **Provider adapter:** implements a marketplace/API provider's contract and translates requests/responses into canonical availability, hold, confirmation, create, cancel, block, release and identity-mapping operations.
2. **Inventory connector:** executes those operations against the authoritative inventory backend for the property.

Register adapters by provider key and contract version. Describe capabilities: discovery, direct booking, reservation/confirmation, cancellation granularity, blocking, ticket capacity, money/time formats and reconciliation support. A property integration instance selects an implemented adapter and stores its supported configuration, scopes and resource mappings.

Adding a property with an existing provider is configuration. Adding a new provider requires a new adapter, contract fixtures, capability validation, failure/retry tests and sandbox certification. Avoid provider-name conditionals throughout the booking engine. New providers may need inbound APIs, outbound APIs or callbacks; implement only the direction specified by their actual contract.

Do not promise unsupported features through generic configuration. KheloMore v1 cannot acquire partial cancellation or shared ticket capacity by turning on a property feature.

## 7. Onboarding workflow

1. Create organization/customer account and first property; assign administrators.
2. Select inventory authority and verify required backend capabilities.
3. Configure timezone/currency, resources, sport associations, grid, calendar, pricing and horizon.
4. Select supported modules, validate dependencies, assign staff permissions and operational ownership.
5. Add provider integration instances, securely issue/configure keys, map IDs and select certified flows.
6. Import future commitments if migration is needed; validate conflicts before opening inventory for sale.
7. Run property-specific sandbox checks and provider certification; publish the configuration version.
8. Pilot, review exceptions and enable production sales for the mapped resources.

A second test property is required before the first production release to prove that property configuration and isolation work. It is not a second production customer.

## 8. Acceptance criteria before implementation is considered complete

- Two isolated test properties run different hours, grids, rates, modules and provider settings using the same deployment.
- New property setup requires configuration/seed or onboarding API calls, not copied code or new database migrations for its ordinary settings.
- Property A can enable Playo and KheloMore; property B can enable one provider and disable offline bookings without affecting A.
- Disabled modules are enforced on backend APIs and jobs; retained bookings can still be cancelled and reconciled.
- Identical external references in different authorized integration scopes do not collide; unauthorized references cannot access another property.
- Offline and provider bookings for the same managed resource cannot both allocate the same cell.
- A resource shared by multiple sports cannot be double-booked through different sport mappings.
- Configuration changes are validated, audited and versioned; grid/authority changes with future commitments require migration.
- Jobs, caches, rate-limit scopes, exports and logs retain tenant/property context.
- Adding a provider adapter does not require changes to the allocation algorithm; activation checks its required capabilities.
- Existing Playo and KheloMore contract/certification behavior continues to pass.

## 9. Remaining property-specific inputs

### Provider documentation findings

- Playo supports order-based reservation/confirmation and non-order direct booking; its documentation does not select a flow for this property. Proposed development baseline: order-based flow, with the direct adapter available through supported configuration. Production selection requires Playo onboarding confirmation.
- Playo explicitly leaves HTTP failures, hold expiry, idempotency/duplicates and retry rules to separate agreement. No actual sandbox URL, credential or onboarding completion is evidenced in the supplied files.
- KheloMore uses direct confirmed booking after payment. Booking creation is idempotent on `km_booking_ref` for at least 90 days; cancel/block/release have documented repeat behavior. Client timeouts are 20 seconds connect and 30 seconds read. The precise retry schedule and late-message edge cases remain to be agreed.
- KheloMore's sandbox is an API Play360 hosts: provide a separate URL/key, at least one venue and two courts, then KheloMore runs certification. This does not require Play360 to receive access to a KheloMore-hosted inventory sandbox.

### GoDaddy hosting preference

User preference: consider GoDaddy for initial hosting. Exact product/plan and budget are not supplied, so hosting compatibility is not yet confirmed for an account.

Latest decision: use GoDaddy Linux VPS; plan size not purchased/confirmed. First property has 4 badminton courts, 4 table-tennis resources, 1 cricket resource and 8 snooker tables (17 total). Actual hours and durations remain configurable. Recommend 2 vCPU/4 GB initially subject to load testing; 4 vCPU/8 GB provides headroom for sandbox/co-hosted services. See the latest sizing section in HOSTING_OPTIONS.md; this supersedes the earlier provisional Render preference.

Product comparison is recorded in [HOSTING_OPTIONS.md](HOSTING_OPTIONS.md). GoDaddy Linux VPS is selected, superseding the earlier provisional Render recommendation. No VPS plan has been purchased; server administration remains to be assigned. GoDaddy's separate Node.js product is not the chosen deployment target.

As checked on 11 October 2026, GoDaddy's [Node.js hosting API](https://developer.godaddy.com/en/docs/api-users/hosting) supports application deployment and its [app requirements](https://developer.godaddy.com/en/docs/api-users/hosting/app-requirements) explicitly address NestJS/TypeScript builds. This is distinct from assuming any ordinary shared/WordPress plan can run the complete backend.

Options to evaluate:

- Linux VPS with root/SSH access: deploy API, worker and static React UI, with PostgreSQL self-hosted or external. Application/runtime, database patching, backups, restore and monitoring need an assigned operator. One VPS remains a single failure domain and must be tested against the partner SLO.
- GoDaddy Node.js hosting: potentially host NestJS and the built React UI, subject to supported runtime/build tooling, external PostgreSQL TLS/network connectivity, persistent worker/scheduler support, limits and response latency. The reviewed Node.js documentation does not establish managed PostgreSQL or a dedicated worker capability; confirm both before selecting it.
- Keep the domain at GoDaddy and host the application/database elsewhere if the chosen plan cannot meet these requirements.

Keep deployment portable. Use separate sandbox/production databases and keys, keep PostgreSQL private, configure secrets outside source control, and verify restart, expiry/outbox processing, restore and load tests before production activation. No hosting purchase or deployment is authorized by this requirements update.

The first property has no existing booking software and will use managed inventory with configurable resources/settings and manual price entry. Before activation, obtain its resource list, operating hours, initial KheloMore availability rates, booking horizon, staff roles, any future commitments recorded manually and selected Playo flow. These settings are editable onboarding data, not hardcoded development prerequisites.

Membership sale/renewal is now initial-release development scope. Plan durations, benefits and payment/suspension policies need definition before enabling sales. A specific external inventory API remains later connector scope. Provider protocol questions still require the respective provider's answer.
## Confirmed channel pricing update — 14 October 2026
Walk-ins, KheloMore and Playo require independent owner/admin-configurable weekday/weekend sport/category rates per property. No shared-price default or implicit cross-channel fallback. Preserve provider financial facts, historical receipts, walk-in floors and shared physical inventory. See docs/engineering/CHANNEL_PRICING_HARNESS.md for permissions, contract boundaries, migration rules and phased verification. Channel administration and KheloMore price resolution are implemented with migration 019; Playo marketplace synchronization is not supported by the supplied contract.

## Manual District bookings — 14 October 2026

District collects payment; staff enters app/email notifications manually. Migration 020, staff entry/register, shared atomic allocation, source-scoped duplicate protection, owner/manager cancellation reasons and versioned reconciliation are implemented. Reports separate manually reported District collections/cancellation value from walk-ins and API-provider collections. No remote synchronization, refund issuance or notification ingestion. Read docs/engineering/DISTRICT_MANUAL_HARNESS.md, DISTRICT_MANUAL_PLAN.md and DISTRICT_MANUAL_RUNBOOK.md. Local persistent migration/setup and actual verification status are recorded in the runbook.

## Operating hours administration — 23 October 2026

Owner/assigned manager Courts & hours UI and scoped staff APIs implement per-resource schedules with sport-group bulk selection, native duration and active status. Migration 021 adds before/after audit. Versioned atomic activation preserves historical and unaffected allocations, rejects changed grids with today/future allocation history, requires partner-coordination acknowledgement and invalidates old quotes. No future-dated committed-grid migration or automatic partner notification. Read docs/engineering/OPERATING_HOURS_HARNESS.md and docs/engineering/OPERATING_HOURS_RUNBOOK.md for actual contracts/safeguards.

## Goods stock — 24 October 2026

User narrowed scope to generic goods purchases/sales; rentals/deposits are deferred. Migration 022 and Stock & goods UI/API implement property/environment-scoped catalog, purchase receipts/costs/supplier invoices, staff sales, reasoned adjustments, durable references, nonnegative balances, owner history and CSV preview/atomic import/export. Receptionists sell/read current stock; owners/managers administer/purchase/import/export. Existing owner reports separate goods sales and purchase acquisition values; no COGS/profit or payment verification. Read docs/engineering/GOODS_STOCK_HARNESS.md, docs/engineering/GOODS_STOCK_PLAN.md and docs/engineering/GOODS_STOCK_RUNBOOK.md for actual contracts, rollout and limitations.



24 October 2026: booking-linked hourly badminton/table-tennis equipment rentals supersede the earlier rental deferral. Admin-configured rate x booked duration x quantity; manual returns, shared available stock for sale/rent, no deposits/overtime in the initial slice. See docs/engineering/EQUIPMENT_RENTALS_HARNESS.md and EQUIPMENT_RENTALS_RUNBOOK.md.


## Planned manual channel availability ? 25 October 2026

Owners/managers can configure weekly sales eligibility and date/time/resource exceptions independently for Playo and KheloMore, then manually reopen free slots if desired. Existing valid holds may confirm before original expiry; bookings/cleanup remain intact. District requires manual external close/reopen acknowledgement; walk-ins remain unchanged. Do not use fake bookings/blocks, remove mappings, change physical hours or infer payment/refund effects. No automatic demand-based reopening in first scope. Requirements/design only, NOT implemented; see [requirements](docs/engineering/CHANNEL_AVAILABILITY_REQUIREMENTS.md), [harness](docs/engineering/CHANNEL_AVAILABILITY_HARNESS.md) and [phased plan](docs/engineering/CHANNEL_AVAILABILITY_IMPLEMENTATION_PLAN.md). Provider wire ambiguities must be settled during sandbox UAT before production activation.
