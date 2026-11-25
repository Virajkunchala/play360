# Staff, local pricing and customer membership harness

Status: confirmed product context and implementation plan, 11 October 2026. These features are not implemented by this document. Read PRODUCT_REQUIREMENTS.md, the root/scoped AGENTS.md files and OPERATIONS_HARNESS.md alongside this harness.

Implementation update: S1 delivers login/logout/current-user, scoped creation/deactivation, staff list/detail, versioned assignment/role editing, session revocation on access changes, trusted owner bootstrap and security tests. See STAFF_AUTH_RUNBOOK.md. Invitations/reset, password changes, explicit session-management/audit views and broader owner lifecycle remain pending; S2–S6 are not implemented.

## Confirmed decisions and precedence

- Owner has organization-wide access; property manager has access within assigned properties, including financial reports. Receptionists operate only assigned properties.
- Receptionists see applicable configured walk-in rates and membership plan prices, enter transaction prices and confirm walk-ins without manager approval.
- Receptionists sell/enrol new customer memberships and renew existing memberships.
- Owner/admin configures base prices through the admin panel. Here admin describes authorized property administration, not unrestricted platform support. Managers configure assigned-property rates under existing delegated permissions; they cannot grant themselves ownership.
- Walk-in amounts must be equal to or above the configured minimum. Membership amounts below the plan base require owner approval before sale/renewal completes. The approved amount becomes the recurring price for that customer and same plan on subsequent monthly renewals, without repeated approval. Further reduction requires fresh approval; managers cannot approve this owner-only exception.
- Server validation is authoritative. A client-supplied minimum, stale quote or direct API call cannot bypass walk-in floors or membership owner approval. Missing configured prices prevent the applicable sale; missing amount is not zero.
- Active memberships extend from their current expiry. Expired memberships restart from the renewal date in the property's business timezone. Future-dated, suspended and backdated renewals need an explicit supported policy; do not silently treat them as expired.
- Revenue totals, settlement/refund reports, unrestricted historical amounts and finance exports remain owner/manager access. Applicable prices and the current transaction amount are explicit receptionist exceptions.
- Customer memberships are now initial-release development scope, optional per property and disabled until implemented and verified. External inventory connectors remain later scope.

These decisions supersede hidden configured prices, arbitrary below-base receptionist pricing, optional price-entry switches and deferring all memberships. Owner-approved recurring membership exceptions supersede the earlier blanket membership floor; walk-in floors remain unchanged. They do not change partner contracts.

## Permission boundaries

| Capability | Owner | Property manager | Receptionist |
|---|---|---|---|
| Organization administration/owner assignments | Yes | No | No |
| Property operational access | Organization properties | Assigned properties | Assigned properties |
| Configure base rates and plans | Yes | Assigned-property administration | No |
| View applicable rate/plan quote | Yes | Yes | Yes |
| Confirm walk-in at or above minimum | Yes | Yes | Yes |
| Sell/renew customer membership | Yes | Yes | Yes |
| Approve below-base recurring membership price | Yes | No | Request only |
| Edit completed transaction amounts/refunds | Authorized audited finance action | Authorized scoped finance action | No |
| Revenue reports and finance exports | Yes | Assigned properties | No |
| Change provider credentials/production gates | Existing provider activation policy | Request/status access | No |

Do not implement an additional operator UI in this slice. Existing operator request-only policies remain separate; they do not inherit receptionist grants. Staff memberships are authorization assignments, never customer subscriptions.

## Authentication design and implementation constraints

Detailed remaining S1 tasks, API proposals, assignment rules, invitation/reset safety and exit gates: [STAFF_MANAGEMENT_HARNESS.md](STAFF_MANAGEMENT_HARNESS.md). Read before extending existing authentication.

Use a shared staff user identity with organization/property assignments. Derive scope from authenticated assignments on every request; never trust an organization ID supplied by the browser. Default deny, including ID-only reads and writes. Deactivated users, removed assignments and revoked sessions lose access promptly.

Use password-specific adaptive hashing, not the API-secret fast verifier. Prefer revocable opaque server-side sessions with hashed token storage, expiry and secure HttpOnly cookies in production. Define cookie/CSRF/CORS policies before implementing browser writes. Bound login attempts, return generic authentication errors, do not log passwords/tokens and never expose password/session records as DTOs.

Bootstrap the first owner through a trusted local administration command, with secrets written privately rather than command-line arguments or logs. Invitations and password reset tokens must be single-use, expiring and stored as verifiers. External email delivery is separate configuration; local development must not send messages automatically. Managers cannot grant owner roles or assignments outside their scope. Audit role/assignment changes without secrets.

## Price and transaction model

Store integer minor units and currency. Resolve an effective versioned base quote from property, resource/sport, local channel, date/time, duration and, where supported, selected membership plan. Define aggregation for multi-slot bookings explicitly; do not compare an hourly rate directly with a multi-hour total.

Persist transaction snapshots: effective configuration/plan version, applicable minimum, charged amount, currency, actor, property, source and timestamp. Record an audit reason for above-base adjustments as an implementation default. Later configuration changes do not alter existing snapshots. Revalidate the effective quote during commit; changed pricing requires a refreshed quote, not silent charging or accepting a stale below-minimum amount.

Local booking commands must use the shared allocation engine with a staff actor context. Do not issue partner keys to receptionists or pretend a manual booking originated at Playo/KheloMore. Allocate, save pricing facts and persist durable replay identity atomically. Success follows commit. Conflict rolls everything back.

Membership sales and renewals need scoped durable idempotency keys. Lock the affected subscription before computing renewal dates. Duplicate retries return the original outcome without collecting again or extending twice; distinct concurrent renewals serialize. Save previous/new validity, plan and price snapshots and actor in the same transaction.

Below-base membership requests remain pending until the owner approves or rejects; no active entitlement or completed financial transaction is created prematurely. Snapshot base, requested/approved amount, customer, plan/version, property, requester, approving owner and effective date. Subsequent monthly renewals reuse the approved amount for the same customer/plan. Plan changes and further reductions require fresh review. Explicit revocation/change must preserve historical snapshots; exact effects of later base-price increases need policy before activation. Concurrent decisions/retries must apply once. Do not implement automatic monthly charging.

Represent validity as a start-inclusive/end-exclusive interval. For example an active entitlement ending 1 November extends from 1 November; an expired entitlement renewed 10 November starts on 10 November. Exact duration units and month-end/leap-day arithmetic must be documented/tested before enabling plan sales. Cross-property benefits, automatic renewals, payment gateways, transfers and refunds are not implicitly authorized.

## Membership scope and pending plan inputs

Core backend implementation now provides configurable month/base-price plans, property module override, customer enrolment, fully-paid sale/renewal receipts, owner approval/rejection and recurring-price revisions. See MEMBERSHIP_RUNBOOK.md. Booking benefits/usage/suspension and UI remain unimplemented; customer entitlement does not bypass booking inventory or walk-in floors.

Confirmed owner recurring-price changes apply to future renewals only, preserving completed prices/validity. Staff calendar/cancellation/blocks are implemented separately; membership service development sequence is in STAFF_CALENDAR_MEMBERSHIP_PLAN.md and remains pending.

Latest clarification: recurring approved membership amount survives plan base-price increases until owner explicitly changes it. Configure calendar-month duration/member rates; fully paid sale/renewal is the proposed interpretation of the user's yes before activating entitlement. Actual durations/benefits remain data to supply. LOCAL_OPERATIONS_DELIVERY.md records the dependent implementation sequence.

Implement plan administration, member/customer lookup, enrolment, property-scoped entitlements, renewal and operational validity views. Do not invent discounts, unlimited play or usage quotas from the word membership. Before benefit implementation, define eligible sports/resources, benefits/rate rules, duration, tax treatment, usage/cancellation reversal, suspension behavior and whether a sale can remain unpaid. These decisions do not block staff authentication or ordinary configured walk-in prices.

Property module checks apply independently of user permission. Disabled memberships prevent new sales/renewals but retain authorized history; entitlement use follows a separately validated policy. Existing bookings and cleanup remain safe. Where benefits consume booking inventory, use the same physical resource conflict domain and atomic usage accounting.

## Development phases and reviewable tasks

| Phase | Deliverables | Exit criteria |
|---|---|---|
| S1: Staff identity | Users/password verifiers, scoped role assignments, sessions, trusted owner bootstrap, login/logout/current-user, revocation and role administration | Cross-property access, role escalation, brute-force controls, CSRF and revocation tested against real API/database |
| S2: Configured local pricing | Scoped base-rate administration, effective quote API, minimum validation, immutable snapshots and safe role DTOs | Receptionist sees applicable quotes, cannot configure prices or submit below minimum; stale/absent rates rejected |
| S3: Staff walk-ins | Staff calendar/details, direct manual booking through shared engine, durable retries and actor audit | Manual/partner race has one owner; pricing/allocation rollback atomic; no manager approval step |
| S4: Membership backend | Plan/customer administration, enrolment, sale/renewal transactions, validity and idempotency; resolve required plan inputs before activation | Expiry rules, date boundaries, concurrent renewals, below-base rejection and module/property isolation pass |
| S5: React console | Login/property switching, owner/manager price and plan setup, receptionist calendar/walk-in/member sale/renewal forms | End-to-end workflows and restricted response/export inspection pass; conflict handling refreshes availability |
| S6: Release hardening | Regression, migrations on populated fixtures, membership benefit tests where configured, operational audit integration and deployment review | No tested scope/finance leak; partner regression intact; restore/runtime checks before production |

Start S1 next. S2 requires actual configurable data, not hardcoded sample prices. S4 and S5 follow stable API contracts; no schedule estimate is promised until their detailed scope is settled. Existing partner certification and VPS release gates remain required.

## Proposed schema and API responsibilities

Review existing tables before adding migrations. Extend staff users/assignments where compatible; introduce session and invitation verifier persistence. Pricing versions and quote snapshots belong to pricing, manual transaction identity/allocations to bookings/inventory, plans/subscriptions/renewal receipts to customer memberships and financial projections to finance. All relationships must enforce organization/property ownership.

Suggested staff route groups: authentication/current-user, staff assignments, property rates/quotes, staff calendar/bookings, membership plans/members/sales/renewals. Final route names/contracts are chosen during S1–S4; these are not existing endpoints. The operations service credentials remain independent machine credentials, not browser staff sessions.

## Required verification

- Unauthenticated, revoked, expired and cross-tenant/property requests fail; managers cannot promote owners or scope themselves wider.
- Receptionists can read applicable quotes and sell/renew, but cannot read aggregate finance or mutate base rates/completed financial records.
- Exact minimum and above minimum succeed; below-minimum walk-ins fail. Below-base memberships stay pending until owner approval; rejected/unapproved requests cannot activate entitlements. Approved recurring amount works next month, further reductions require new approval and managers/receptionists cannot self-approve. Negative, missing, incorrect currency/precision and overflow fail.
- Forged floor, stale plan/rate version, cross-property customer/plan/resource IDs and disabled modules fail without partial writes.
- Manual versus partner booking races allocate once; retry after lost response preserves IDs and transaction amounts.
- Active versus expired renewal, exact expiry boundary, timezone/month-end/leap-year cases and concurrent duplicate requests preserve valid intervals.
- Renewal failures roll back entitlement and financial/audit changes. Logs/errors/events contain no raw contacts, credentials or unrestricted finance.
- Meaningful real-PostgreSQL/API checks use existing scripts; add new suite commands only when the suite exists. UI verification follows actual implementation.


Coaching plan setup: user selected Kids Coaching, Beginner Coaching, Intermediate Coaching, Advanced Coaching, Competitive Training and Adult Coaching; all INR500 for exactly 30 days, editable later. No sport inferred or coach/batch/attendance/benefit entitlements added. Migration 025 adds nullable duration_days to plans and immutable transaction snapshots. NULL preserves calendar-month legacy plans/receipts; fixed days use exact date arithmetic. Active renewal extends expiry; expired renewal restarts today. Existing owner approval and recurring price rules remain unchanged. Admin UI chooses exact days or calendar months.
