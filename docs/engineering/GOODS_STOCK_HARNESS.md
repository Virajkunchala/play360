# Goods stock, purchases and sales

Confirmed 24 October 2026: implement generic goods (water, beverages, sports accessories) purchases and sales now; ALL rental, deposit, return and hourly pricing features are deferred. Court/time inventory stays separate.

Plan: migration/balance ledger and contracts; authorized catalog/settings/purchase/sale/adjustment APIs; CSV preview/atomic import and exports; Stock & goods UI; owner reports; PostgreSQL/browser tests and local migration.

Initial permissions follow existing staff boundaries: receptionist sees current item prices/balances and records sales at or above configured unit price. Owner/assigned manager administer catalog, purchase receipts/costs/supplier invoices, stock adjustments with reason, imports/exports and full history/reports. Purchase cost is restricted financial data. No payment gateway/automatic collection/settlement or inferred profit/COGS.

Optional property/environment module defaults disabled. Admin can prepare zero-stock catalog while disabled; positive opening stock, purchases, sales, adjustments and imports require enabled module. Existing history stays readable when disabled. Organization/property/environment are derived and checked server-side; staff session/CSRF only, never partner keys.

SKU is stable case-normalized per property/environment; integer units, category/unit labels, active flag, minimum unit sale price and reorder level are owner-configurable. Quantity balance cannot become negative or exceed one billion. Purchases increase available stock, sales decrease it. Adjustments have explicit signed delta and reason. Opening quantities are separate ledger entries, not invented supplier purchases. Item edits never reset stock.

All balance, immutable transaction/price/item snapshots and audit commit atomically. Durable reference uniqueness and request hash prevent duplicate purchases/sales/adjustments. Same payload replay returns original receipt; changed reference payload conflicts. Live item version validates current price; current balance is checked under database serialization. Preserve original body/reference after unknown network outcome. No deletion/editing of completed transactions; correction uses a reasoned adjustment, not a hidden rewrite. Product returns/refunds and batch supplier invoices are later scope.

Business date defaults to IST today; no future dates, receptionist sales today only. Earlier owner-entered dates label record date; stock updates immediately and historical as-of balances are not reconstructed. Totals are reported values, not cash verification; purchases are stock acquisition cost, not cost of goods sold.

CSV: max100 new items and60KB CSV within overall64KB request, strict headers, quoted cells/BOM/CRLF supported. Preview validates every row and returns errors without committing. Persist valid actor/property/environment-bound draft expiring in30minutes; commit rechecks existing/duplicate SKU and commits all items/opening entries or none. Repeated confirmed draft returns original result. Imports create NEW items only; no silent overwrite of existing stock/prices. Export catalog and immutable transactions separately; cap1000 rows and fail explicitly rather than truncate; no contacts; spreadsheet formula-leading text neutralized. Existing-item changes use edit/adjustment forms.

Verification: roles/tenants/environments, disabled module, repeated commands and last-unit races, stale price/version, stock floor/overflow, audit rollback, purchase-cost privacy, import parsing/collisions/expiry/atomic replay, safe CSV export, separate owner financial totals and browser purchase/sale/import.


24 October 2026 simplification: the everyday workflow is item + quantity + unit price for purchases and sales, with automatic stock updates. No supplier or invoice entry, accounting workflow or COGS calculation is required. Transaction references are generated internally for safe retries, not entered by staff. Stock correction remains an optional owner/manager action with a reason. Existing historical records and optional API fields are preserved; rentals remain deferred.


24 October 2026 equipment update supersedes earlier rental deferral: badminton/table-tennis items can now be rented against confirmed bookings using booked duration x configured hourly rate x quantity, with manual returns. Balls/shuttlecocks may also be sold via the existing goods flow. Shared available stock prevents selling issued units; no deposits/overtime in this slice. See EQUIPMENT_RENTALS_HARNESS.md and EQUIPMENT_RENTALS_RUNBOOK.md.
