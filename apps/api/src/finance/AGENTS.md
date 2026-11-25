# Finance

Read docs/engineering/FINANCIAL_REPORTING_HARNESS.md and REPORTS_RUNBOOK.md for implemented owner/manager reporting. Preserve IST event dates, exact minor units/CSV decimals, pending/hold exclusions, readonly scope checks and cross-property total exclusion. Reporting does not infer cash, settlement, refunds or profit and never mutates payment effects.

Own collected/refundable/refunded amounts, balances and discrepancy records. Marketplace paid amount is not property settlement; do not allocate KheloMore total among entries without defined policy.

Deduplicate financial effects on retries/cancel. Playo cancel price means refundable amount, refundAtPlayo reported refund. Play360 does not initiate marketplace refunds.

Revenue reports and general financial read/edit remain owner/manager only. Receptionists may see applicable base quotes/current charged amounts through new walk-in, membership sale and renewal commands, always at or above the configured minimum. This is not unrestricted historical finance access. Never leak unrestricted amounts through logs, exports, audit or notifications. Provider-required financial payloads use separate service authorization.

Collections: read PAYMENTS_HARNESS.md and PAYMENTS_RUNBOOK.md before money changes. Preserve activation windows, canonical source balances, immutable idempotent receipts, original-method refund/reversal bounds and actual actor versus balance actor. Full membership payment split must commit with the request when tracking is enabled. Never infer customer refund from cancellation or cash receipt from charges. Bank reviews are manual, not provider verified. Reopening a cash day preserves versions and cannot alter an acknowledged handover.
