# Separate purchase, sales and rental reports

Confirmed request: separate reports for goods purchases, goods sales and equipment rentals. Keep the inventory workflow simple; no suppliers, COGS, profit or payment inference.

Implementation plan: add a scoped reporting route, exact aggregate totals and paginated immutable detail projections; add three report views with date filters and CSV; verify access, dates, totals, pagination, opening exclusion and browser switching/download; rebuild and restart the local backend.

Owner/assigned manager only, using live staff sessions and property reporting-module checks. Receptionist, operator, partner keys and foreign property/organization/environment access remain denied. Goods-module disablement preserves financial history but does not override reporting permissions. No customer contacts or supplier fields in responses/exports.

Purchase/sales dates use entered goods business dates. Only purchase/sale receipts count; opening quantities and stock corrections do not count. Rental charges use issue timestamps in IST and retain original charge/rate/quantity snapshots. Returns and outstanding quantities show current status for rentals issued in the selected period, not historical as-of status. Returns do not reverse charges. No deposits, settlement or verified cash collection is inferred.

GET `/staff/reports/goods` accepts propertyId, kind (`purchases`, `sales`, `rentals`), from/to (inclusive ISO dates, at most 366 days), optional after UUID and format (`json`, `csv`). Full-period summary includes entry count, quantity and amount in paise; rental summary also includes returned/outstanding units. Detail pages contain 100 rows, ordered by immutable UUID, with nextCursor. Summary is for the whole period, not just the loaded page. Rental detail includes booking/resource IDs, booked minutes and current returned/outstanding units. Display dates use the existing ordinal format.

CSV exports all matching rows irrespective of page cursor, maximum 1,000 entries; larger exports fail explicitly and request a shorter date range. Exact decimal INR, safe quoted cells and spreadsheet-formula neutralization. Empty reports return zero totals and no rows. Amount/count overflow fails rather than silently losing precision. Report reads have no stock or payment effects; summary/details use a single database transaction and the shared organization lock to serialize stock commands. Return status is current when read.

No migration required. Stock items and rental issues retain their original records. Existing financial dashboard, booking analytics and daily aggregate CSV stay available alongside the new detailed reports.

Verification: backend/UI production builds and strict typechecks passed. Goods/rental/report PostgreSQL suite 9/9; existing financial-report suite 4/4; browser suite 13/13 (including report switching and rental CSV download); unit suite 13/13. No migration required. Local API on port 3000 rebuilt/restarted for the new routes.
