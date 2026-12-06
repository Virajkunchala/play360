# Direct staff walk-in booking API

Dashboard recent bookings: latest8 confirmed booking operations across service dates, ordered by first confirmation timestamp (creation fallback for legacy direct bookings), with current cancellation status. Exclude unconfirmed/expired holds and maintenance; retries do not create new rows. Read-only staff `/staff/bookings/recent?propertyId=<uuid>&limit=8` rechecks live property/environment scope and excludes cross-property operations. Response contains operational court/time/source/status only, no amounts or customer contacts. Refresh with calendar or manually; future/current service dates offer Show on calendar.

Booking error refinement: client distinguishes missing sport price, expired/changed quote, occupied slot and grid migration instead of one generic conflict. Refresh quote preserves current customer entry and does not silently change charged amount. Known rejected quote/validation requests unlock the form; ambiguous network failures retain original reference/body for safe replay. New Booking respects the selected resource filter and is disabled if no displayed resource has a free slot. Missing TT/Snooker/Cricket prices must be configured by owner/manager; no minimums are guessed.

Walk-in request validation identifies rejected name, mobile, charge, payment and quote fields without returning the submitted values. The popup shows the reason where staff can correct it and retry.

Apply migration 014 and restart the API. Authenticate using STAFF_AUTH_RUNBOOK.md; requests use the staff cookie, exact configured Origin and X-CSRF-Token. Owner, assigned manager and receptionist can create walk-ins without approval. Offline bookings must be enabled.

Apply all migrations including 015, which scopes staff retry references by environment as well as organization/property. Migrations 014/015 were applied to the configured development database.

First create a current quote as documented in PRICING_RUNBOOK.md. Then POST `/staff/bookings`:

```json
{
  "propertyId": "10000000-0000-4000-8000-000000000001",
  "reference": "WALKIN-unique-reference",
  "quoteId": "replace-with-quote-uuid",
  "amountMinor": 120000,
  "currency": "INR",
  "customer": { "name": "Customer name", "mobile": "+919999999999" }
}
```

amountMinor is integer paise and must be at least the current quoted total. Missing/expired quote, changed rate/configuration, disabled module, closed/inactive resources and occupied cells prevent new booking. Supported properties currently use managed inventory, IST and INR.

Success returns bookingId, status and replay. All selected native cells, immutable minimum/final price snapshots, customer/actor/source facts and outbox commit atomically. No Playo/KheloMore integration is used to represent a staff booking. Partner and staff requests share resource-day locks and active allocation constraints.

Reuse the same reference and exactly the same payload after a lost response. Identity is scoped by organization/property. Completed retries preserve original IDs even if the quote subsequently expires or rates change. A different quote/amount/customer under the same reference returns 409. If a newly created request conflicts, no partial operation or snapshot remains. Retry requires current staff/property authorization; removing staff access prevents recovery through that session.

GET `/staff/bookings/:id` returns an operational projection (id/state/property/slots/time) in the authenticated property scope. It excludes historical financial amounts and raw customer contact payloads. It is not a finance report or searchable calendar.

Worker projections, queue monitoring and reconciliation recognize staff provenance/environment without a partner integration. Existing partner paths remain intact. Allocation checks occur on the primary database; quoted prices never guarantee availability.

Current limitations: graphical calendar/customer lookup UI and membership sales, benefits, renewal and owner approval remain pending. Staff cancellation/release and maintenance endpoints are documented below. Do not use partner cancellation credentials to impersonate staff cleanup. No external payment gateway or notifications are triggered.

## Staff calendar and cleanup update

GET `/staff/bookings/calendar?propertyId=<uuid>&date=YYYY-MM-DD` returns configured native cells, status and source across staff/partner allocations without prices or contacts. All assigned staff can read; dates must be within the configured horizon. It is an API, not a graphical calendar.

POST `/staff/bookings/:id/cancel` cancels a staff booking. POST `/staff/bookings/blocks` accepts propertyId, unique reference and slots (propertyId/resourceId/date/startTime/endTime per entry). Maintenance batches are all-or-nothing and require staffBlocks enabled. POST `/staff/bookings/blocks/:id/release` releases that staff block only. These writes require owner/assigned manager, session, exact Origin and CSRF; receptionists are denied. Body for cleanup may be empty.

Repeated cancellation/release is safe. Cleanup remains available when creation modules are disabled, retains immutable financial/customer/actor records and releases only the operation's allocations. Partner IDs cannot be cancelled/released through these routes. Cancellation records no inferred refund; financial adjustments are separate policy. Unknown/foreign IDs are hidden. Every state change has an actor audit and transactional event.

No schema migration is required for this update; restart API after building. Customer lookup/calendar UI and membership sales/renewals/approval remain pending. Membership owner price revisions will affect future renewals only, as confirmed by user.

Latest verification: strict typecheck, 10 units and all 102 real-PostgreSQL/API regression tests passed. Calendar, role-denied cancellation/block/release, safe terminal retries and disabled-module release are covered alongside existing partner/inventory races.

`npm run test:pricing` includes staff quote-to-booking tests; `npm run test:local` runs full regressions. Use disposable test databases only.

Verification: full regression 101/101 and 10 units/typecheck passed. Final focused pricing/staff checks exercise snapshot rollback, minimum validation, retry, operational details, worker projection and partner allocation races. The last environment-reference correction was verified through focused tests, not a second full-run claim.
## Manual District bookings — 14 October 2026

District collects payment; staff enters app/email notifications manually. Migration 020, staff entry/register, shared atomic allocation, source-scoped duplicate protection, owner/manager cancellation reasons and versioned reconciliation are implemented. Reports separate manually reported District collections/cancellation value from walk-ins and API-provider collections. No remote synchronization, refund issuance or notification ingestion. Read DISTRICT_MANUAL_HARNESS.md, DISTRICT_MANUAL_PLAN.md and DISTRICT_MANUAL_RUNBOOK.md. Local persistent migration/setup and actual verification status are recorded in the runbook.

