# Configured pricing harness and development plan

Status: planned S2 backend scope. No pricing administration/quote endpoints are implemented yet. Read PRODUCT_REQUIREMENTS.md, STAFF_MEMBERSHIP_HARNESS.md, LOCAL_OPERATIONS_DELIVERY.md and the pricing/database/contracts instructions before coding.

Implementation update: P1 local base-rate PUT/list, persisted quote POST/read, native-range aggregation and current-version/expiry checks are implemented with migration 013. Actual contracts are in PRICING_RUNBOOK.md. Override windows, final booking commit snapshots/floors and membership plan/agreement integration remain pending. No pricing UI is implemented.

## Confirmed product rules

- Prices are dynamic property data. Initial resources and sample fixture rates are not production defaults.
- Owner and assigned-property manager configure local rates and plan prices. Receptionists read applicable quotes and enter final amounts; they cannot edit base rates or completed financial records.
- Walk-in charged amount must be equal to or above the configured applicable minimum. No manager approval or price-entry switch bypasses this rule. Missing price rejects a sale; explicit zero is different from missing.
- Membership below-base amount requires owner approval. Approved same-customer/same-plan recurring amount carries into later monthly renewals and survives base-price increases until owner changes it. A further reduction requires new approval. Managers cannot approve this exception.
- Local membership benefits never silently alter Playo/KheloMore requests. KheloMore incoming payment mismatch must not reject an otherwise valid partner booking. Playo prices/paidAtPlayo remain distinct contract facts.
- Prices, collections, refunds and settlements are separate concepts. Quotes do not imply a payment gateway, inventory reservation or customer entitlement.

## Scope and boundaries

Build local walk-in rate configuration and quotes first. Membership plan prices are versioned with plan definitions in the membership phase; do not create a disconnected duplicate plan catalog in pricing. Design the common quote/snapshot contract now, then integrate plans and owner-approved agreements when membership services exist.

Existing resource_schedules.rate_minor drives generated partner/native cells; inventory_cells.price_minor is persisted per cell. Do not casually edit generated cell prices, bump grid versions or silently change partner rates while implementing local rate administration. Introduce a local channel rate boundary and explicitly document migration/fallback. Local sellable quotes require an activated local rate; sample schedule rates may be copied only through an explicit reviewed setup operation.

Initially support tax-inclusive INR rates with the current managed IST backend. Currency is property data and must match supported capabilities; unsupported currency/timezone combinations fail rather than misleadingly convert. No currency exchange, tax engine or arbitrary pricing scripts.

## Rate resolution proposal

Configure a base rate per physical resource/native slot for local walk-ins. Resource-to-sport associations validate sport selection; the same resource still has one allocation domain. Use native slot duration from effective scheduling data, not a hardcoded hour or per-person assumption. Per-person tariffs require an explicit quantity/capacity model and stay unsupported initially.

Resolve each native cell deterministically: exact-date override, then weekday/time-window override, then base rate. Use mutually exclusive rules at equal precedence; reject ambiguous overlap on activation rather than rely on insertion order. Version the complete effective rate set. Rate windows must align to native boundaries and property timezone. Quote all cells in the requested range and sum their minor-unit amounts exactly. A multi-resource/multi-range quote is one total with a per-entry breakdown; reject duplicate/overlapping input cells.

P1 initially delivers base rates and native-range quotes. P2 adds dated/day/time overrides under the same versioned contract. Do not advertise unsupported override fields in P1. Changes to hours/grids remain catalog/configuration scope; local pricing does not migrate existing inventory grids.

## Authorization and response design

Use staff session authentication, never partner or operations keys. Organization is derived from authenticated access. Validate property, resource, sport, rate-version and quote IDs against that organization and assigned property, including ID-only requests.

Owners/managers receive rate administration history and audit in scope. Receptionists receive only applicable current quote data and selected plan prices, not unrestricted historical booking amounts, revenue summaries or finance exports. Disabled local booking modules reject actionable walk-in quotes; administrative rate setup may proceed before enabling sales. Existing transaction cleanup/history remains authorized after module disablement.

Recheck live actor/session assignments inside administration/commit transactions. Follow existing staff access-change serialization so a concurrently demoted manager cannot activate rates. Do not embed customer contacts or secrets in rate audits/errors.

## Proposed schema

Review current migrations before choosing the next number. Proposed normalized records:

- local_rate_versions: organization/property/resource/channel, monotonically increasing version, currency, native-slot amount, lifecycle/effective timestamp, actor and creation time.
- local_rate_rules: typed windows/dated overrides tied to one version, delivered only in P2 with overlap constraints.
- pricing_quotes: opaque UUID, organization/property/creator, channel, canonical input fingerprint, rate/config versions, base and total breakdown, currency, expiry. No allocation or payment side effect.
- transaction_price_snapshots: base minimum, charged amount, applicable version(s), quantity/native cells, currency, quote identity, actor/source/time; saved with the final booking or membership transaction, not before it succeeds.

Composite ownership foreign keys protect property/resource relationships. Use integer minor units with safe bounded totals, never floating-point accumulation. Preserve activated/historical versions and snapshots; don't delete old rates to fix data. Quote identity must not substitute for customer/property authorization.

## Proposed APIs and contracts

| Route group | Responsibility |
|---|---|
| GET /staff/properties/:propertyId/rates | Scoped owner/manager rate administration list/detail with pagination |
| PUT /staff/properties/:propertyId/resources/:resourceId/rate | Create/activate supported base-rate version with expectedVersion, amountMinor and currency |
| POST /staff/pricing/quotes | Validate property/resource/sport/channel/ranges; persist and return applicable quote |
| GET /staff/pricing/quotes/:id | Authenticated scoped quote projection; deny expired/foreign identity use |
| Staff booking create (S3) | Revalidate quote and submitted charge, atomically allocate and snapshot |
| Membership sale/renewal (S4) | Resolve plan/agreement price; request owner approval if needed; snapshot on completion |

These routes are proposals until code exists. DTOs reject unknown administration fields, unsafe integers, negative amounts, mismatched currency, invalid date/time, cross-property resources and unsupported channels. Use bounded batch sizes and existing Origin/CSRF checks for browser writes. Rate changes require expectedVersion; stale edits return 409.

Quote lifetime proposed technical default: five minutes, configurable within bounded limits. Expiry does not hold inventory. At booking commit compare all effective rate/grid versions under transaction locks. A changed/expired quote returns a refresh-required conflict, never silently changes the charge. Client-provided minimums/totals are not trusted. Immutable quote data alone is insufficient if configuration changed.

## Transaction and retry invariants

Rate activation is atomic and auditable; concurrent expected-version edits have one winner. If activation conflicts, retain the previous complete rate set. Rate changes affect new quotes, not existing bookings or approved recurring membership agreements.

Booking commit locks rate versions consistently with shared inventory locks. Persist allocation, durable idempotent receipt and snapshot together. Retry after a lost response returns the original completed snapshot even if rates later change; a changed amount/body under the same idempotency key conflicts. New quotes never overwrite original receipts. Detailed lock order must be documented when integrating S3 rather than adding ad hoc nested transactions.

Membership approval snapshots requested/base/approved amounts, customer/plan and approving owner. Pending approval grants no entitlement. Existing agreement amounts are not recalculated from today's base price. Expired/revoked agreements need explicit owner policy; do not invent revocation during quote resolution.

## Development steps and exit gates

| Step | Deliverable | Verification |
|---|---|---|
| P1.1 | Strict money/rate DTOs, normalized scoped version migration and safe administration | Invalid amounts/currency, property/resource FK, receptionist denial and manager isolation |
| P1.2 | Atomic base-rate activation with optimistic version and audit | Concurrent edit, stale version, demoted actor and rollback tests on real PostgreSQL |
| P1.3 | Native-range quote service/API with version/expiry and role projection | Off-grid/overlap/missing rates, midnight/horizon, multi-cell total and cross-property ID checks |
| P1.4 | Booking snapshot/validation integration contract and runbook | Test harness verifies below-base/forged/stale quotes; final allocation snapshots completed in S3 |
| P2 | Dated and day/time overrides with deterministic precedence | Mixed-window totals, ambiguous overlap rejection and preserved old snapshots |
| P3 | Membership plan quote/agreement integration | Owner-only below-base approval, recurring approved price after base increase; completed in S4 |

Implement P1 first, then S3 staff booking integration; build membership quote/approval integration with S4. Do not mark end-to-end minimum-price enforcement complete until the actual booking/sale commands use it. No UI or deployed pricing screen is delivered by backend APIs alone.

## Verification checklist

- Exact base and above base accepted by local commits; below-base walk-in rejected. Missing/negative/unsafe/incorrect currency fails; configured zero is explicit.
- Quotes expand native cells and price the actual duration, including mixed rates when supported. No duplicate cells, fake sport/resource combinations or unsupported per-person assumptions.
- Replayed committed commands preserve original amounts/IDs. Rate/quote changes cannot modify history or allow stale below-floor charge.
- Authenticated foreign organization/property/quote IDs fail. Receptionists cannot administer rates or read historical finance; manager changes stay scoped.
- Concurrent rate activation has one version winner. Audit failure rolls back activation. Removed staff authority cannot commit rate changes.
- Expired quotes/disabled modules are rejected for new transactions. Reading availability is not allocation confirmation.
- Existing KheloMore/Playo serialization, rate mismatch semantics and inventory races continue to pass.
- Use existing npm run check and npm run test:local. Add a focused pricing suite/script only when implemented. No tests or migrations run against production; preserve development data.

## Inputs and completion reporting

Actual rates, exceptional windows and membership plan values are onboarding data. Initial backend implementation need not wait for those values. Per-person pricing, dynamic tax, discount benefits and authority to sell below walk-in minimum are not assumed.

At each handoff state which APIs/migrations exist, tests actually run, whether development migration applied, and what still depends on S3/S4. Pricing administration, quote generation and final transaction enforcement are separate completion claims.
## Confirmed channel pricing update — 14 October 2026
Walk-ins, KheloMore and Playo require independent owner/admin-configurable weekday/weekend sport/category rates per property. No shared-price default or implicit cross-channel fallback. Preserve provider financial facts, historical receipts, walk-in floors and shared physical inventory. See CHANNEL_PRICING_HARNESS.md for permissions, contract boundaries, migration rules and phased verification. This is confirmed planned work, not implemented channel administration or partner price synchronization.

## Channel pricing implementation — 14 October 2026

Migration 019 and owner/scoped-manager UI/API now configure independent weekday/weekend rates for walk_in, khelomore and playo. Walk-in resolver filters its channel; KheloMore availability resolves current configured channel rates even for previously generated cells. Existing partner payment/replay and allocation semantics remain unchanged. Playo rates are stored locally with an explicit unsynchronized notice because its supplied availability contract has no price field. Earlier pending statements are historical; see CHANNEL_PRICING_RUNBOOK.md for setup, actual contracts, missing-rate behavior and rollback compatibility. Partner production remains gated.

