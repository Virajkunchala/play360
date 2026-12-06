# Instruction map

Timed Snooker walk-ins use the staff Bookings controller, shared inventory backend and walk-in payment ledger. The dashboard controls and setup are described in [Snooker sessions](SNOOKER_SESSIONS_HARNESS.md).

Staff reservations by membership type, slot release and the District checklist are described in the [Membership bookings plan](MEMBERSHIP_BOOKING_PLAN.md).

Collections module added under Finance and the staff Collections screen. Read [PAYMENTS_HARNESS.md](PAYMENTS_HARNESS.md), [implementation plan](PAYMENTS_IMPLEMENTATION_PLAN.md) and [runbook](PAYMENTS_RUNBOOK.md). Property/environment tracking is opt-in via owner/manager; activation windows prevent guessed legacy balances. Cash/UPI/split receipts, outstanding/refund due, explicit bounded refunds/corrections, per-staff totals, daily cash closing/handover and manual UPI statement review are implemented locally. New membership requests require full payment split atomically when enabled. No automatic bank verification, expenses, automatic float carry-forward or marketplace payment recollection.

Read root AGENTS.md first. Scoped AGENTS.md files apply to their directory and descendants; parent rules still apply. These are planned directories containing instructions, not implemented modules. Move instructions with a module if its location changes.

| Directory | Responsibility |
|---|---|
| apps/api | Backend boundaries |
| apps/api/src/identity | Roles, property scope, keys |
| apps/api/src/configuration | Module settings and versions |
| apps/api/src/catalog | Resources, sports, calendars |
| apps/api/src/onboarding | Property setup |
| apps/api/src/inventory | Allocation and availability |
| apps/api/src/inventory-backends | Inventory authority interface |
| apps/api/src/orders | Holds and expiry |
| apps/api/src/bookings | Booking lifecycle and walk-ins |
| apps/api/src/pricing | Rates and manual entry |
| apps/api/src/finance | Financial events and access |
| apps/api/src/operations | Staff workflows |
| apps/api/src/memberships | Planned property membership sales/renewals; disabled until implemented |
| apps/api/src/integrations | Provider boundary |
| apps/api/src/integrations/playo | Playo v2 |
| apps/api/src/integrations/khelomore | KheloMore v1 |
| apps/api/src/integrations/registry | Capability checks |
| apps/worker | Durable jobs |
| apps/admin | React console |
| packages/database | Migrations and constraints |
| packages/contracts | Schemas and projections |
| tests | Verification |
| infra | Deployment and recovery |

Shared context files in this directory: CONTEXT.md, WORKFLOW.md, DECISIONS.md and TASK_TEMPLATE.md.

Revenue/booking reporting definitions, permissions and date/scope rules: FINANCIAL_REPORTING_HARNESS.md; implemented API/UI/export instructions: REPORTS_RUNBOOK.md.

Category weekday/weekend quote resolution, legacy-rate compatibility and persisted resource labels: SPORT_PRICING_HARNESS.md.

React console workflow/privacy plan: ADMIN_UI_HARNESS.md. Actual local run/build/login instructions and remaining scope: ADMIN_UI_RUNBOOK.md.

Implemented core membership contracts and limitations: MEMBERSHIP_RUNBOOK.md (plans/enrolment/sale/renewal/owner approval/recurring price); booking benefit extensions remain future work.

Remaining calendar/cleanup and membership sequencing: STAFF_CALENDAR_MEMBERSHIP_PLAN.md. Staff API behavior is documented in STAFF_BOOKINGS_RUNBOOK.md; customer memberships are not yet implemented.

Staff quote-to-booking allocation/minimum/retry invariants: STAFF_BOOKINGS_HARNESS.md; implemented API instructions: STAFF_BOOKINGS_RUNBOOK.md.

Configured local pricing, native-range quotes and S3/S4 snapshot integration plan: PRICING_HARNESS.md (planned, not implemented).

Local base-rate/quote APIs are now implemented; PRICING_RUNBOOK.md documents contracts and remaining S3/S4 integration.

Four-section local staff/pricing/bookings/membership delivery plan and pending status: LOCAL_OPERATIONS_DELIVERY.md.

Detailed staff-management completion plan: STAFF_MANAGEMENT_HARNESS.md (staff listing, assignments, password lifecycle, invitations, recovery and audit). API names are proposals until implemented.

Staff permissions, configured minimum prices, manual bookings and membership sale/renewal plan: STAFF_MEMBERSHIP_HARNESS.md. Read before implementing identity, pricing, bookings, memberships, finance or the React console. This is planned scope, not implemented endpoints.

Partner-specific review and implementation harness: KHELOMORE_INTEGRATION.md. Read it with the supplied KheloMore draft before changing adapter or reliability behavior.

Playo review/plan and accepted local-only settings: PLAYO_INTEGRATION.md. Read it with playo-api_integration and the complete Postman collection before changing Playo behavior.

Maintain short cross-cutting root rules and detailed module rules. Reference supplied contracts instead of copying whole schemas. Keep confirmed requirements distinct from proposals. Add runnable verification only once tooling exists; instructions need tests/CI to enforce behavior. Do not add blanket approval requirements for routine development.
Channel pricing ownership and implementation plan: CHANNEL_PRICING_HARNESS.md, CHANNEL_PRICING_IMPLEMENTATION_PLAN.md and CHANNEL_PRICING_RUNBOOK.md (implemented administration and KheloMore consumption; Playo synchronization unsupported).


## Manual District bookings — 14 October 2026

District collects payment; staff enters app/email notifications manually. Migration 020, staff entry/register, shared atomic allocation, source-scoped duplicate protection, owner/manager cancellation reasons and versioned reconciliation are implemented. Reports separate manually reported District collections/cancellation value from walk-ins and API-provider collections. No remote synchronization, refund issuance or notification ingestion. Read DISTRICT_MANUAL_HARNESS.md, DISTRICT_MANUAL_PLAN.md and DISTRICT_MANUAL_RUNBOOK.md. Local persistent migration/setup and actual verification status are recorded in the runbook.

## Operating hours administration — 23 October 2026

Owner/assigned manager Courts & hours UI and scoped staff APIs implement per-resource schedules with sport-group bulk selection, native duration and active status. Migration 021 adds before/after audit. Versioned atomic activation preserves historical and unaffected allocations, rejects changed grids with today/future allocation history, requires partner-coordination acknowledgement and invalidates old quotes. No future-dated committed-grid migration or automatic partner notification. Read OPERATING_HOURS_HARNESS.md and OPERATING_HOURS_RUNBOOK.md for actual contracts/safeguards.

## Goods stock — 24 October 2026

User narrowed scope to generic goods purchases/sales; rentals/deposits are deferred. Migration 022 and Stock & goods UI/API implement property/environment-scoped catalog, purchase receipts/costs/supplier invoices, staff sales, reasoned adjustments, durable references, nonnegative balances, owner history and CSV preview/atomic import/export. Receptionists sell/read current stock; owners/managers administer/purchase/import/export. Existing owner reports separate goods sales and purchase acquisition values; no COGS/profit or payment verification. Read GOODS_STOCK_HARNESS.md, GOODS_STOCK_PLAN.md and GOODS_STOCK_RUNBOOK.md for actual contracts, rollout and limitations.



24 October 2026 equipment update supersedes earlier rental deferral: badminton/table-tennis items can now be rented against confirmed bookings using booked duration x configured hourly rate x quantity, with manual returns. Balls/shuttlecocks may also be sold via the existing goods flow. Shared available stock prevents selling issued units; no deposits/overtime in this slice. See EQUIPMENT_RENTALS_HARNESS.md and EQUIPMENT_RENTALS_RUNBOOK.md.


Separate goods reports: Reports now contains Purchases, Sales and Rentals views, each with independent date filters, full-period totals, paginated item-level details and separate safe CSV export. Owner/manager only; opening/corrections excluded from purchases/sales, rental charges use IST issue dates and return counts are current status. No migration required. See GOODS_REPORTS_HARNESS.md.


## Planned channel availability (manual reopen) ? 25 October 2026

Requirements/design only; no policy implementation or production activation. Read [CHANNEL_AVAILABILITY_REQUIREMENTS.md](CHANNEL_AVAILABILITY_REQUIREMENTS.md), [CHANNEL_AVAILABILITY_HARNESS.md](CHANNEL_AVAILABILITY_HARNESS.md) and [implementation plan](CHANNEL_AVAILABILITY_IMPLEMENTATION_PLAN.md). User confirmed configurable Playo/KheloMore new-sales closure and manual date/time-specific reopening, District manual checklist, walk-ins unchanged, and honouring existing valid holds until original expiry. Keep physical inventory/blocks separate, preserve receipts/cleanup/finance and existing pricing/hours/mappings. KheloMore commercial-closure status/ownership and post-cancel behavior plus Playo error/freshness semantics require explicit partner UAT; do not claim the supplied contracts already define them.

Staff Bookings register: staff-bookings.controller.ts and ManagedInventoryBackend.staffBookingRegister own the scoped read API; apps/admin/src/booking-register.tsx owns filter/list/detail UI. See BOOKING_REGISTER_HARNESS.md.

Developer monitor: apps/api/src/operations/developer-monitor.controller.ts and developer-monitor.service.ts own explicit developer access and host/DB/worker snapshots; request-metrics.ts plus bootstrap middleware own bounded traffic timing. apps/admin/src/developer-monitor.tsx owns the UI. See DEVELOPER_MONITOR_HARNESS.md and DEVELOPER_MONITOR_RUNBOOK.md.
