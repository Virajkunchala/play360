# Financial and booking reports

Cancellation rule confirmed 25 October 2026: cancelled Playo/KheloMore bookings yield zero property booking value. Preserve gross historical customer collections and refund facts. New confirmation-cohort fields partnerGrossBookedMinor, partnerCancelledBookedMinor and partnerRemainingBookedMinor use Playo priceMinor (booking value) and KheloMore payment.amount (no separate booking value supplied). Cancelled cohort includes later cancellations; remaining is a current-status view, not a historical closing balance. Separately partnerCancellationAdjustmentsMinor uses cancellation-event dates and partnerNetMovementMinor = period confirmations minus period cancellations, including prior-month bookings; negative movement is valid. Daily CSV includes all five values. JSON/UI partnerBookings retains confirmation/cancellation dates and original/remaining values. No commission or settlement inferred; missing values flagged and excluded, holds without confirmation excluded, cross-property totals excluded, repeats deduplicated. No original receipts or partner cancellation contracts changed.

Staff activity report: Reports ? Staff activity provides owner/assigned-manager date/staff/action filtering, grouped totals, walk-in price snapshots, goods quantities/unit amounts/immutable balanceAfter, rental issue/return actors and hourly charges, membership requester/approval state and CSV. Dates are action recording dates in IST. Max 5000 records per period; reduce date range on overflow. Current status is separate from the original action; no cancellation actor or cash receipt is inferred. Apply migration027 and restart API. New membership receipts carry environment provenance; older untagged receipts are excluded with a count. Existing aggregate reports remain unchanged. See STAFF_ACTIVITY_HARNESS.md.

Apply migration 018, build the UI (`npm run ui:build`) and restart API. Owners and assigned-property managers get Financial activity cards on Dashboard and Reports in navigation. Receptionists/operators cannot request JSON or CSV even by URL. Reporting must be enabled in the property configuration; first local fixture has it enabled. Readonly report APIs make no payments/refunds or booking changes.

GET `/staff/reports?propertyId=<uuid>&from=YYYY-MM-DD&to=YYYY-MM-DD` accepts an inclusive range up to 366 days. Staff session authentication derives organization/environment and rechecks current role/property assignment. JSON provides separate totals, daily confirmation/cancellation events, channel analytics and current resource utilization. Add `format=csv` to export aggregate daily values. CSV contains no contacts/customer names or arbitrary user text and uses exact minor-unit decimal conversion.

## Meaning of financial indicators

- Walk-in booked value: committed charged price snapshot recognized on confirmation date. It is not proof of cash collected.
- Walk-in cancellation value: original charged amount as a value adjustment on cancellation date. This does not issue or confirm a cash refund.
- Membership payments: recorded paid amount of completed sale/renewal, recognized at completion/owner approval date. Pending/rejected requests excluded.
- Partner collections: provider-reported payment amounts recognized at confirmation, including bookings later cancelled. They are not property settlement.
- Partner refunds: Playo refundAtPlayo facts recognized when refund.reported is recorded. KheloMore refund outcome remains unknown; cancellation alone is not a refund fact.

Financial event dates use IST; they may differ from the date the court is booked for. Dashboard schedule uses service date; financial cards use recording/event date. Holds are not recognized as confirmed collections until confirmation. Reports use deduplicated operation/receipt facts; retries do not multiply totals.

Daily chart compares walk-in booked values and membership payments separately. Booking source counts cover confirmations/cancellations within the range and active reserved operations created in it. Resource utilization uses current confirmed allocations divided by generated native minutes for selected service dates. Ungenerated days are not invented as capacity; closed/blocked time is not a revenue value. These views are not historical allocation snapshots.

Cross-property partner booking groups with only a total amount are excluded from property finance rather than split; response includes an exclusion count. No customer's other-property amount is exposed. Existing financial history/snapshots remain unchanged.

## UI use

Open Reports, choose From/To dates and generate a report. The current month-to-date loads initially. Daily chart, booking source table, resource utilization and daily table are followed by definitions/limitations. Export daily CSV is role-protected by the backend. Refreshing Dashboard calendar also refreshes financial cards. A missing endpoint/error displays unavailable figures rather than fabricated zeroes.

The updated local preview is on http://127.0.0.1:3100/ . To use the standard 3000 process, restart it after building; an older running API does not acquire new report routes automatically.

## Verification and remaining scope

Run `npm run test:reports` for real PostgreSQL authorization, receipt deduplication, cancellation, membership completion, refund and IST-boundary checks; `npm run test:ui` for financial visibility/Reports UI; `npm run test:local` for complete backend regressions. 112 backend cases, 11 units/types and 4 browser scenarios passed; migration 018 applied to local database.

Final focused reporting suite 4/4 also verifies exclusion of a cross-property booking-level total without exposing or splitting the amount. The full run preceded this added focused case; no extra full-run count is claimed.

Not implemented: walk-in payment-method ledger/cash reconciliation, actual marketplace settlements/commissions/tax/profit, membership refund/suspension accounting, historical as-of allocation reconstruction, per-resource division of booking-level partner amounts, or automated external financial exports. These need explicit data/policy rather than inferred amounts. Reports are operational recorded facts, not accounting statements or settlement certification.
## Manual District bookings — 14 October 2026

District collects payment; staff enters app/email notifications manually. Migration 020, staff entry/register, shared atomic allocation, source-scoped duplicate protection, owner/manager cancellation reasons and versioned reconciliation are implemented. Reports separate manually reported District collections/cancellation value from walk-ins and API-provider collections. No remote synchronization, refund issuance or notification ingestion. Read DISTRICT_MANUAL_HARNESS.md, DISTRICT_MANUAL_PLAN.md and DISTRICT_MANUAL_RUNBOOK.md. Local persistent migration/setup and actual verification status are recorded in the runbook.

## Goods stock — 24 October 2026

User narrowed scope to generic goods purchases/sales; rentals/deposits are deferred. Migration 022 and Stock & goods UI/API implement property/environment-scoped catalog, purchase receipts/costs/supplier invoices, staff sales, reasoned adjustments, durable references, nonnegative balances, owner history and CSV preview/atomic import/export. Receptionists sell/read current stock; owners/managers administer/purchase/import/export. Existing owner reports separate goods sales and purchase acquisition values; no COGS/profit or payment verification. Read GOODS_STOCK_HARNESS.md, GOODS_STOCK_PLAN.md and GOODS_STOCK_RUNBOOK.md for actual contracts, rollout and limitations.



Separate goods reports: Reports now contains Purchases, Sales and Rentals views, each with independent date filters, full-period totals, paginated item-level details and separate safe CSV export. Owner/manager only; opening/corrections excluded from purchases/sales, rental charges use IST issue dates and return counts are current status. No migration required. See GOODS_REPORTS_HARNESS.md.

Verification: backend/UI production builds and strict typechecks passed. Goods/rental/report PostgreSQL suite 9/9; existing financial-report suite 4/4; browser suite 13/13 (including report switching and rental CSV download); unit suite 13/13. No migration required. Local API on port 3000 rebuilt/restarted for the new routes.

Cancellation-value verification: build/typecheck passed, reporting real-PostgreSQL suite8/8 (including duplicate cancellation, different Playo price/collection/refund values, unchanged original payment and cross-month event/cohort reconciliation), browser regression17/17 and read-only local dashboard/reconciliation/CSV smoke check passed. Updated local API restarted on3000; no schema migration needed for this change.
