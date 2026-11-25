# Goods stock

Read docs/engineering/GOODS_STOCK_HARNESS.md. Scope is goods purchases/sales/adjustments only; booking-linked badminton/table-tennis rentals are implemented; deposits are deferred. This is separate from court-slot inventory. Preserve property/environment and live staff permissions, nonnegative balances, durable reference idempotency, atomic transaction/audit, immutable prices and purchase-cost privacy. CSV imports create new items with explicit opening balances only; preview/commit atomically and protect exported text from spreadsheet formulas.

Read EQUIPMENT_RENTALS_HARNESS.md and EQUIPMENT_RENTALS_RUNBOOK.md in docs/engineering. All sale/purchase/correction paths preserve rental_out and its total-stock limit. Rentals use scoped confirmed booking/resource/date, snapshotted hourly prices, durable issue/return receipts and manual cleanup even when disabled.
