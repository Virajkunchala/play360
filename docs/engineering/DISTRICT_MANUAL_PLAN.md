# District manual delivery plan

Read DISTRICT_MANUAL_HARNESS.md. This is a manual staff workflow; no District API or email automation exists.

1. Storage: migration 020 adds staff_source to durable manual identity and District metadata/payment/review/cancellation records. Existing walk-ins remain walk_in, partner records untouched. Preserve references and history.
2. Engine/API: canonicalize all ranges, authorize staff property, replay by source-scoped identity, atomically allocate/write metadata/event/audit. Reuse shared staff cancellation with mandatory District reason; version reconciliation edits.
3. UI: District bookings navigation, prepaid app/email entry, multiple ranges, durable-reference retry, operational register, admin review/cancellation. Calendar source and navigation distinguish District.
4. Reporting/operations: separate District collections/cancellation values in JSON/daily CSV and owner UI; worker activity/reconciliation show true source, never expose customer/payment payloads.
5. Verification/release: real-PostgreSQL conflict/replay/rollback/security checks, browser create/reconcile/cancel and receptionist restrictions, full backend regressions. Apply 020 and restart locally; CSV import and external synchronization remain later scope.

Implementation delivered in the above slices. Verification results and exact endpoints are in DISTRICT_MANUAL_RUNBOOK.md. Production supervision/restore certification remains separate.
