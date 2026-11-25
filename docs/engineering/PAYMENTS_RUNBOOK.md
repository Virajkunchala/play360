# Cash/UPI collections and cash closing

Inline payment refinement: walk-in, goods-sale and rental-issue forms show Cash/UPI/split/Record later. Selected payments commit atomically with allocation/stock/charge under the original source reference; source retries cannot duplicate receipts. Record later leaves an outstanding balance. Purchase/stock-adjustment forms do not collect customer money. Memberships show Cash/UPI fields with full payment required when enabled. When tracking is disabled, selectors remain visible but disabled with an explicit owner/manager activation instruction; no feature is silently enabled.

Apply migrations028 and029 and restart the API after building. Open Collections as owner/manager and enable tracking when ready. Activation affects only charges created within enabled windows. Earlier transactions remain unclassified; do not enter them as new cash or treat them as unpaid. Disabling tracking stops new collections but preserves history, original retries, refunds/reversals and closings.

## Operating workflow

1. Create the walk-in, goods sale or rental normally. Collections lists its canonical charge and outstanding balance. Choose Record payment, amount and Cash/UPI/Cash+UPI. Split cash cannot exceed the entered payment; remainder is UPI. Optional UPI reference prevents reuse of an exact known reference.
2. Membership sale/renewal shows payment-method fields when tracking is enabled; the cash/UPI split must total the full paid amount. The payment receipt and request/completion commit together. Below-base money is recorded while approval remains pending. Rejection leaves refund due; no automatic refund occurs.
3. Cancellation releases inventory but does not return money. Owner/manager explicitly records a refund against an original receipt. Refunds are bounded by original cash/UPI parts minus earlier refunds/corrections. Refunding a sale/rental/membership does not cancel it or reverse goods stock/entitlement. Use each source module for source state.
4. Reverse entry corrects a wrong register entry without claiming a customer refund. The acting manager is retained; balance correction is attributed to the original collector. Record the correct replacement as a new collection. Corrections/refunds retain original receipts. Closed affected cash days require reopening first.
5. Review per-staff cash, UPI, refund/correction and net totals. Receipts carry original source identifiers and staff/times. CSV exports role-scoped receipts and safe escaped text. All payment facts are staff-recorded.
6. At end of day enter opening cash float, cash counted, handed-over amount and any discrepancy note. Expected cash = opening float + cash collections - cash refunds - cash corrections. Retained cash = counted - handed over. Opening float is manually declared; no expenses/withdrawals or automatic float carry-forward exist. Do not acknowledge a handover until cash was actually received.
7. Current-day closing is versioned and blocks later receipts affecting that staff day. A manager may reopen today before handover acknowledgement; previous version stays visible. Acknowledged handovers cannot be reopened in this version. Staff should close after the final collection: multiple shifts per day and prior-day edits are not supported.
8. Owner/manager can mark UPI receipts checked against a statement or unresolved with a note. This is a manual review, never bank/provider verification or settlement confirmation. No bank credentials or external integration is configured.

Receptionists cannot enable tracking, refund/reverse, view other staff unrelated receipts, acknowledge handovers or review bank statements. Their operational charge list is today only; owners/managers can select older charge dates. Property/environment is derived from the authenticated session. Prepaid Playo/KheloMore/District are excluded from reception collection targets. A linked local equipment rental can still be collected separately.

## Endpoints

All routes use staff session/CSRF under `/staff/properties/:propertyId/collections`:
- GET/PUT `/settings` (writes owner/manager).
- GET `?from=YYYY-MM-DD&to=YYYY-MM-DD&format=json|csv` (inclusive IST dates; max366 days/max500 results per list; narrow dates if exceeded).
- POST `/receipts`: durable reference, scoped target kind/ID, direction collection/refund/reversal, integer cashMinor/upiMinor, optional UPI reference; negative effects require originalId and reason and manager role.
- POST `/closing`: expectedVersion, openingMinor, countedMinor, handoverMinor, note.
- POST `/closing/action`: actorId/date/version/action reopen or acknowledge (owner/manager).
- POST `/receipts/:id/review`: expectedVersion/state checked|unresolved/note (owner/manager).

Never retry an ambiguous payment with a new reference. The console retains the original body, locks navigation and offers Retry same receipt; reload/closing the browser still requires operator reconciliation against the register. This is a cash register, not proof of an external transfer. UPI references are optional and exact-match checks cannot identify duplicate cash entered under unrelated references.

## Reproducible verification

`npm run test:collections` uses a dedicated isolated PostgreSQL database; `npm run test:ui` verifies the staff console. Existing aggregate booking-value reports remain charge/receipt reports; do not add their figures to collection totals, which would count the same business twice. Cash refunds belong to the staff member paying them out; register corrections adjust the original collector, while retaining the manager who performed the correction. Staff closing is daily, not a multi-shift till ledger.

Activation provenance: migration029 captures collection_window_id on canonical source insertion through scoped database triggers. Eligibility is not guessed from timestamps, which can precede activation when a transaction waited for a lock. Existing explicit ledger receipts remain visible for cleanup. No timestamps, historical payment methods or unknown charges are backfilled.

## Verified local delivery

Migrations028/029 applied; API restarted on3000 and readiness returned200. First property's tracking remains disabled with zero collection receipts/closing entries; no demo cash/UPI transactions or guessed historical payments were added. Enable Collections explicitly before recording new test transactions.

Verification: backend build/UI typecheck/build passed; final full real-PostgreSQL regression162/162, including9 collection lifecycle cases; browser19/19, including split receipt, manual UPI review, CSV, closing and handover. Cases cover ten concurrent identical retries, competing overpayment, original method refund bounds, immutable receipt/audit rollback, separate reversal actor/balance attribution, disabled/legacy tracking and creation provenance, membership full-payment atomicity, rejected membership refund due, cancelled walk-in refund due, prepaid exclusion, rental return charges and versioned closing.

Known scope limits: one charge per receipt (combined checkout/multi-charge UPI allocation is later scope); exact supplied UPI references cannot be reused across different collection receipts. No automated statement ingestion, gateway verification, tax invoices, expenses/withdrawals, multiple daily shifts or automated opening-float carry-forward. General API logging/latency observability remains separate.

Inline payment verification (26 October 2026): API/UI build passed; collection suite11/11 and browser suite20/20 passed. Browser explicitly collected at walk-in, goods sale, rental issue and membership sale, with exactly one receipt per source. API verifies inline retry deduplication and full stock/allocation rollback for closed-till payment failure. Property tracking remains opt-in; disabled selectors show activation guidance. No additional migration for inline commands.
