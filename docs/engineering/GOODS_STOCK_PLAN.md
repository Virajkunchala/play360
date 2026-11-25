# Goods stock delivery plan

Authority: GOODS_STOCK_HARNESS.md. Generic goods remain simple purchases/sales. Booking-linked rentals are now separately implemented under EQUIPMENT_RENTALS_HARNESS.md; deposits remain excluded.

1. Data/contracts: migration 022 creates environment/property-scoped settings, items, immutable transactions and import drafts. Existing booking inventory is untouched. Integer units and minor-unit money only.
2. API engine: live role/scope checks; catalog versions; durable transaction references; purchase/sale/adjustment balance and financial snapshot/audit in one transaction; module gating and retained history.
3. Import/export: strict CSV parser/schema, validation preview, actor-bound expiring draft, atomic collision recheck/commit/replay; safe owner exports with explicit row limits.
4. Console: one Stock & goods page for current balances/search/reorder indicators, owner catalog and stock receipts/adjustments, staff sales, import/export and owner history. Shared inline validation and preserved uncertain-request body.
5. Reporting: owner/manager goods sale values and purchase acquisition values by entered business date in existing reports/dashboard/CSV; no inferred cash collection, margin, COGS or settlement.
6. Verification/release: PostgreSQL concurrency, idempotency, module/access/finance isolation, import atomicity and audit rollback; unit parser checks; browser purchase/sale/import; full regressions, migration and restart instructions.

All implementation slices are present. Actual local verification/migration status is in GOODS_STOCK_RUNBOOK.md. Rentals, customer returns/refunds, fractional units, pack conversion, expiry batches, purchase orders and multi-item invoice atomicity remain future scope.


24 October 2026 simplification: the everyday workflow is item + quantity + unit price for purchases and sales, with automatic stock updates. No supplier or invoice entry, accounting workflow or COGS calculation is required. Transaction references are generated internally for safe retries, not entered by staff. Stock correction remains an optional owner/manager action with a reason. Existing historical records and optional API fields are preserved; rentals remain deferred.
