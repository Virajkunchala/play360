# Staff activity reporting harness and implementation plan

Owner/assigned manager only; live staff session, organization/property/environment scope and reporting module are checked server-side. Receptionists cannot retrieve JSON or CSV. Report actions by actual immutable creator/requester, not the current logged-in owner. Include deactivated staff with history. No customer contacts, secrets or purchase supplier details.

Implement: read-only consolidated report for walk-in creation, goods transactions, rental issues/returns, membership requests; staff/date/type filters, per-staff totals, detailed rows and CSV in Reports. Dates filter recorded action timestamps in IST, not backdated goods business dates. Show business/service dates separately. Current cancellation/return/approval states are snapshots; never attribute a later cancellation to the original creator. Membership approval identity is separate from requester. Completed membership payments alone count toward paid totals; pending/rejected amounts remain visible as requests. Charges are not verified cash.

Goods balanceAfter comes from immutable receipt, never reconstructed from current stock. Unknown legacy balances remain null. Rentals expose quantities issued/returned, booked minutes and hourly rate snapshots; no cash inference. Max 5000 rows; reject oversized periods instead of silently truncating totals. CSV must neutralize spreadsheet formulas and escape arbitrary text. Safe integer totals required.

Membership receipts historically lack environment metadata. Add nullable provenance column; tag new receipts at creation; exclude unknown legacy membership receipts with explicit warning/count instead of guessing environment. No changes to existing approval/renewal behavior.

Plan: additive provenance migration and write tagging; repeatable-read scoped API and safe export; owner Reports UI; real PostgreSQL permissions/accuracy/filter/export checks and browser regression; local migration and verified restart.

## Delivery and verification

Implemented endpoint: GET `/staff/reports/staff-activity?propertyId=<uuid>&from=YYYY-MM-DD&to=YYYY-MM-DD&actorId=<optional uuid>&kind=<optional kind>&format=json|csv`. UI: Reports ? Staff activity. Staff list comes from activity in the chosen period and includes inactive historical actors. Filters do not change original receipts. Local migration027 applied; API restarted on3000.

Verification: build/typecheck passed; reporting real-PostgreSQL suite7/7 (including permission denial, filters, immutable balances, idempotent sale, unknown membership provenance and separate rental return actors); membership suite6/6; existing browser suite17/17. Additional live local read-only browser check passed for owner report, type filter, CSV download and mobile overflow after responsive containment. No production deployment/certification.

Limitations: no payment-method ledger or end-of-shift reconciliation, no inferred cancellation actor, no historical stock reconstruction where receipt lacks balanceAfter, no snapshot of legacy membership plan names (current plan name is labelled), no global API logging/latency subsystem delivered by this report. Periods over5000 source actions must be narrowed even when filtering a particular actor/type. New membership environment attribution does not retrofit environment isolation throughout the older membership module.
