# Collections implementation plan

1. Add migrations028 and029: environment/property activation windows, immutable cash/UPI collection/refund/reversal receipts, versioned staff daily closings and append-only manual bank reviews.
2. Reuse live staff scope validation and canonical source receipts. Transactionally serialize collection and source state changes. Require full membership payment split on enabled properties; keep approval logic and entitlement atomicity.
3. Add Collections navigation and operational register. Owner/manager sees property/per-staff totals, receipt export, explicit refunds/reversals, bank checks and handover review; receptionists see operational charges and their balance-related receipts/closing. Preserve ambiguous receipt payloads and block navigation until resolved.
4. Verify replay, concurrent overpayment, bounded refunds, collector attribution for corrections, cancellation refund due, rental return charges, legacy/disabled windows, membership rollback, closing version/races, authorization/CSV privacy and browser flows.
5. Apply additive migration locally, restart API, leave collection tracking disabled until owner explicitly enables. Record test evidence and actual limitations in PAYMENTS_RUNBOOK.md.

Phase 1 includes collections, cash/UPI split and outstanding balances. Phase 2 includes current-day closing, handover acknowledgement and manual UPI statement review. Automatic bank/provider verification, payment gateway charges, expenses/withdrawals, multi-shift closing, automated float carry-forward, historical backfill and tax invoices are separate scope.

Activation provenance: migration029 captures collection_window_id on canonical source insertion through scoped database triggers. Eligibility is not guessed from timestamps, which can precede activation when a transaction waited for a lock. Existing explicit ledger receipts remain visible for cleanup. No timestamps, historical payment methods or unknown charges are backfilled.
