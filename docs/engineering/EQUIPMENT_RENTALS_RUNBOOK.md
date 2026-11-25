# Equipment rentals

Apply migration `023_equipment_rentals.sql` with PostgreSQL running (`npm run db:migrate`), build `npm run build:all` and restart the API. No rental quantities or prices are seeded. Local verification results are recorded below after checks complete.

In **Stock & goods**, enable goods transactions and add equipment using the ordinary item/purchase form. Owners/managers expand **Configure hourly rental prices**, select the item, badminton or table tennis, and enter its hourly INR rate. Enable that item's rentals. Current goods sale prices remain independent. Items are assigned one rental sport each; use separate SKUs for sport-specific equipment.

To rent, select booking date, confirmed booking/resource, equipment and quantity. Bookings include walk-ins, manual District, KheloMore and confirmed Playo orders/direct bookings. The selector displays resource, ranges, source and abbreviated internal booking ID. Review the calculated amount and issue. Dashboard booked-slot details also link to the equipment screen; select the corresponding booking there. Held/unconfirmed, cancelled, foreign-property, foreign-organization and other-environment bookings cannot receive new issues. Only badminton/table-tennis resources matching the item's configured sport qualify.

Charge uses all booked ranges for the selected resource/date, summing minutes without charging gaps; it does not multiply the durations of unrelated courts/dates in a batch. INR50/hour x 120 minutes / 60 x 2 = INR200. Partial hours are proportional; round the final line to nearest paise, half up. Prices and booking-range snapshots survive later rate edits. Charges are recorded at issue, not verified payments. No deposit, actual-time timer, overtime, payment gateway or refund automation.

Use **Rental register & returns** for outstanding issues. Enter the returned quantity and use **Record equipment return** to restore those units; partial returns are supported. Owners/managers can turn off **Outstanding returns only** to review completed rentals, and use Load more for paginated records. Issued stock remains unavailable for sales/new rentals until returned. Cancellation, rate disablement and goods disablement do not silently return equipment; manual returns remain available. Lost/damaged equipment write-off and charge reversals are later scope; do not record a physical return for missing equipment.

Sale and rental use the same item's available pool. A ball/shuttlecock sale permanently removes stock; a rental temporarily moves stock to rented-out. No supplier workflow or COGS is introduced. Goods stock table shows both available and rented-out quantities. Goods transaction CSV contains purchases/sales/corrections, not equipment movements; rental charges appear separately in owner financial totals and daily report CSV. Full rental ledger CSV/import is not implemented.

## Staff API

Base `/staff/properties/:propertyId/equipment`, staff session, CSRF and configured Origin required. Owners/managers configure rates; authorized receptionists can read outstanding operational lists, issue and return. Completed rental history is owner/manager only. Operators cannot use these routes. Unrestricted reports remain owner/manager only.

- `GET /rates`: itemId, sport, hourlyMinor, enabled, version.
- `PUT /rates`: itemId, sport (`badminton` or `table_tennis`), hourlyMinor (integer paise), enabled, expectedVersion (0 for first configuration). Version mismatch conflicts.
- `GET /bookings?date=YYYY-MM-DD`: confirmed eligible bookings in property/environment, source, resource and ranges/duration. Bounded to 500 operations; excessive result fails explicitly.
- `POST /rentals`: reference, itemId, operationId (internal booking UUID), resourceId, date, quantity, expectedVersion (rental rate version). Returns id, minutes, hourlyMinor, quantity, totalMinor, currency, replay.
- `GET /rentals?open=true|false&after=<uuid>`: 50 rows, nextCursor; operational item/booking/charge snapshots without customer contacts or supplier costs.
- `POST /rentals/:id/return`: reference, quantity. Returns id, cumulative returned, outstanding and replay. Quantity must not exceed remaining units.

References are generated internally by UI. Retry an ambiguous issue/return with the exact original body/reference; forms retain it while mounted. Replays return original receipts, not live balances. Changed payload under the same reference conflicts. If navigating away after an uncertain outcome, check the register before issuing another command. Stock/receipt/audit commit atomically under the existing organization lock plus row locks. Database constraints enforce nonnegative counts and available + rented-out capacity; composite foreign keys protect item/resource/organization links. Returns cannot increase availability twice.

## Rollout

Additive migration preserves existing goods data. Do not drop rental tables to roll back application code: return cleanup and historical charges must remain accessible. Disable item rental rates to stop new issues, finish outstanding returns, and deploy a compatible build. Existing partner API contracts and court allocation behavior are unchanged. This feature does not certify either partner integration.

## Local verification ? 24 October 2026

Migration 023 applied to the configured persistent local database. Backend/UI builds and strict typechecks passed. Full real-PostgreSQL/API regression suite: 132/132. Browser suite: 12/12, including owner hourly prices, receptionist issue, correct charge and return stock restoration. Unit suite: 13/13. Goods/rental checks cover all four booking origins, concurrent identical issues and returns, sale-versus-rental last-unit conflict, changed reference conflict, rate snapshots, cross-property/environment denial, incorrect sport/state, audit rollback, partial returns and cleanup after cancellation/disablement. Browser test accounts are isolated so existing login limits are unchanged. Restart the API and refresh the UI to load the new routes and assets.


Separate goods reports: Reports now contains Purchases, Sales and Rentals views, each with independent date filters, full-period totals, paginated item-level details and separate safe CSV export. Owner/manager only; opening/corrections excluded from purchases/sales, rental charges use IST issue dates and return counts are current status. No migration required. See GOODS_REPORTS_HARNESS.md.
