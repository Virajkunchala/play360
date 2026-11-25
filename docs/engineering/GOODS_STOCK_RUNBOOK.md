# Goods stock operations

Apply migration 022 with PostgreSQL running, build npm run build:all and restart the API. Open Stock & goods. This is goods inventory, separate from courts/slots. Rentals and deposits are NOT implemented by this module.

## First setup

Owner or scoped property manager enables Goods transactions (default disabled), adds an item SKU/name/category/unit/minimum sale price/reorder level, then records a purchase receipt with item, quantity, purchase price per unit and date. Alternatively, enter an opening quantity when creating an item; this is an initial stock balance without invented purchase cost. SKU is normalized uppercase and immutable. Item edits change metadata/prices/status, not quantity.

Receptionists record sales only. They see balances/current prices but no supplier costs, purchase history, export or administration. Enter sale quantity and unit sale price at least the configured price. Owner/manager purchases increase available units; sales reduce them. Reasoned signed adjustments correct available stock without modifying posted transactions. Counts cannot become negative. Inactive items cannot be purchased/sold; an admin may adjust inactive stock.

Transactions update available stock immediately. Owner-entered past dates label business records; they do not reconstruct historical stock balances. Future dates are rejected; receptionist sales use IST today. Values are tax-inclusive INR as entered; no tax calculation, payment collection, supplier payment or profit/COGS inference.

## Retry and history

Each transaction has a durable reference. Retry an uncertain submission with the original body/reference; the form retains it while mounted. Editing after a known rejection is permitted. Changed payload under the same reference fails. A successful replay returns its original receipt/balanceAfter, not a promise about current stock; the UI reloads current balances. If navigating away after an uncertain response, check owner history before creating another reference.

Item creation uses a stable client UUID and creation hash so retries cannot duplicate opening stock. Opening transactions, purchase/sale snapshots and adjustments are immutable. There is no transaction deletion, sale refund, supplier return or automatic stock correction.

Disablement blocks new quantity mutations/imports but preserves reads/history and exact transaction recovery. Zero-stock catalog administration remains possible. All records and imports are organization/property/environment scoped.

## CSV import/export

Download template or use these exact headers:

```csv
sku,name,category,unit,sale_price_inr,reorder_level,opening_quantity,active
WATER-500,Water bottle 500 ml,Beverages,bottle,20.00,10,0,true
```

Use integer quantities, decimal INR (max two decimals), true/false active flag. Quoted commas/newlines/escaped quotes, CRLF and UTF-8 BOM supported. Maximum 100 new items and 60,000 CSV characters; overall JSON body still has a 64-KB limit (UI checks encoded request size). No file is executed.

Preview lists all row errors without saving items. Valid preview creates a 30-minute actor-bound draft. Confirm rechecks permissions/module and existing SKU; collisions cause complete rollback. Retrying confirmed draft returns the original import result. No existing SKU is silently overwritten. Use item edit/purchase/adjustment instead. Opening quantities create explicit opening ledger entries, not supplier purchases.

Owner/manager exports catalog and transactions separately, maximum 1,000 rows; exceeding that fails rather than silently truncating. Catalog export's opening_quantity is current stock, useful only for a NEW destination/property; reimport to the same property is rejected. Formula-leading text is prefixed with an apostrophe for spreadsheet safety. Exported text can therefore differ by that protective prefix. Transactions include supplier and purchase costs and are restricted to owner/manager.

## Staff API

Base /staff/properties/:propertyId/goods, staff session/CSRF/origin required:

- GET base: q, after (SKU cursor), limit1..100; current prices/counts/settings, no purchase costs.
- PUT /settings: enabled, expectedVersion. Owner/manager.
- PUT /items: id, expectedVersion, sku, name, category, unit, saleMinor, reorderLevel, active, openingQuantity. Owner/manager.
- POST /transactions: reference, itemId, expectedVersion, kind (purchase/sale/adjustment), quantity, unitMinor, businessDate, supplier/invoice/reason. Sale is available to receptionist; other kinds admin only. Adjustments require nonzero signed quantity, zero unit price and reason.
- GET /transactions: after numeric cursor, limit1..100. Owner/manager only.
- POST /import/preview: csv; returns draftId/items or row errors.
- POST /import/:id/commit: owner/manager who previewed the file.
- GET /export?kind=catalog|transactions: restricted safe CSV.

Goods settings are a separate override, not a baseline property configuration/grid version change. No service/partner keys are accepted. Scope/actor is rechecked inside transactions. Full audit failure rolls stock and receipts back.

## Reporting and limitations

Existing owner reports and daily CSV include goodsSalesMinor and goodsPurchasesMinor, recognized on entered IST business dates. Neither affects court booking counts, partner collections, District values or membership payments. Opening/adjustment entries are excluded from purchase/sale totals. No refunds, stock valuation, expiry-lot tracking or profit claim.

Tests: dedicated goods integration suite (via existing temporary PostgreSQL test runner), npm run test:local, npm run test:ui and npm run check. See final verification entry below for actual results; no production deployment or external payments are implied.

24 October 2026 verification: all 130 backend real-PostgreSQL/API tests, all 11 browser tests and 12 unit tests passed. Backend/UI builds and strict typechecks passed. Dedicated goods suite passed all 5 groups. Migration 022_goods_stock.sql applied to the configured persistent local database. No real items/quantities were guessed or seeded; owner must enable the module and configure stock. The unexecuted rental draft was replaced after user narrowed scope; no rental tables/features were deployed.


24 October 2026 simplification: the everyday workflow is item + quantity + unit price for purchases and sales, with automatic stock updates. No supplier or invoice entry, accounting workflow or COGS calculation is required. Transaction references are generated internally for safe retries, not entered by staff. Stock correction remains an optional owner/manager action with a reason. Existing historical records and optional API fields are preserved; rentals remain deferred.

Simplification verification: UI production build and backend build passed; all 11 real-browser integration checks passed, including purchase, sale, stock balance and CSV import, with supplier/reference inputs absent. No database migration is needed for these form changes.


24 October 2026 equipment update supersedes earlier rental deferral: badminton/table-tennis items can now be rented against confirmed bookings using booked duration x configured hourly rate x quantity, with manual returns. Balls/shuttlecocks may also be sold via the existing goods flow. Shared available stock prevents selling issued units; no deposits/overtime in this slice. See EQUIPMENT_RENTALS_HARNESS.md and EQUIPMENT_RENTALS_RUNBOOK.md.


Separate goods reports: Reports now contains Purchases, Sales and Rentals views, each with independent date filters, full-period totals, paginated item-level details and separate safe CSV export. Owner/manager only; opening/corrections excluded from purchases/sales, rental charges use IST issue dates and return counts are current status. No migration required. See GOODS_REPORTS_HARNESS.md.
