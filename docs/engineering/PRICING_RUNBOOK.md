# Local base-rate and quote API

## Snooker table prices (migration 036)

Use **Pricing & plans → Direct walk-ins → Snooker → Snooker table prices**. Pick an active Snooker table with 60-minute slots and save its weekday and weekend hourly prices. **Use default Snooker prices** restores the sport default or legacy fallback on the next booking or session. Existing sessions and finalized charges keep their recorded prices.

Owners and assigned managers can use `GET` and `PUT /staff/properties/:propertyId/resources/:resourceId/snooker-rate`. GET returns `resourceId`, `version`, `weekdayMinor`, and `weekendMinor`. PUT takes `expectedVersion` and both amounts in INR paise. Both amounts can be null to remove the override. Version 0 means no override has been saved. Stale edits return HTTP 409. Apply migration 036 before starting the new API.

## Sport category update (migration 017)

Pricing & plans now configures one weekday/weekend pair per sport: BT — Badminton, TT — Table Tennis, Snooker, Cricket, and any other configured sport. Both amounts are per native slot. Default weekend is Saturday/Sunday; weekendDays can be configured through the category API. GET `/staff/properties/:propertyId/sport-rates` lists unique categories; PUT `/staff/properties/:propertyId/sports/:sport/rate` accepts expectedVersion, weekdayMinor, weekendMinor and weekendDays (Sunday=0).

An activated category overrides local resource rates for matching sport/date quotes; existing resource history stays as fallback for unconfigured categories. Old uncommitted resource quotes become stale after category activation. Both quote read and final staff booking use the shared resolver, preserving minimum/day-type/rate snapshots. Partner prices and completed receipts are unchanged. Mixed slot durations within one sport reject activation rather than pricing incompatible grids silently.

Resource tracking labels BT01, TT01, SN01, CR01 are stored separately from physical IDs and shown in the calendar/filter/details. Existing mappings and inventory conflict domains remain unchanged. Migration backfills existing resources and assigns future resource codes on their first sport association.

Apply migrations with PostgreSQL running, then restart the API. Authenticate as staff using STAFF_AUTH_RUNBOOK.md. Every write requires exact Origin, session cookie and X-CSRF-Token.

PUT `/staff/properties/:propertyId/resources/:resourceId/rate` accepts expectedVersion, amountMinor and currency INR. amountMinor is the tax-inclusive price per native resource slot in integer paise, not per hour/person. For example 60000 means INR 600 per configured native slot. expectedVersion 0 creates the first local rate; subsequent edits use the current version. Concurrent/stale edits return 409. Owner and assigned manager only; no sample rate is activated automatically.

GET `/staff/properties/:propertyId/rates` returns latest resource rates for authorized administrators. Optional after is a resource-ID cursor and limit is 1–100. Continue from the last resourceId returned until an empty page. Receptionists cannot read administration/history through this route.

POST `/staff/pricing/quotes` accepts:

```json
{
  "propertyId": "10000000-0000-4000-8000-000000000001",
  "entries": [{
    "resourceId": "badminton-1", "sport": "badminton",
    "date": "2026-10-12", "startTime": "06:00", "endTime": "08:00"
  }]
}
```

Use a date within the actual property's booking horizon and configured grid. At INR 600 per one-hour native slot, this two-hour quote totals 120000 paise. Entries are bounded to 100 and must not overlap on the same resource/date. Courts, associations and durations are configured data. End time 00:00 means end of the business date; requests do not cross into the next date. Invalid grids, missing rates, unsupported sports and disabled offline-booking modules reject quotes.

Response includes quote id, currency, totalMinor, configuration version, per-entry rate version/native-cell count/minimum and expiresAt. Quotes expire in five minutes. GET `/staff/pricing/quotes/:id` rechecks authenticated property access, module, current configuration/rate versions and expiry; stale/expired quotes return 409. Quotes persist their original pricing facts and reserve no inventory.

Partner schedules/cell prices are unchanged. This version implements local base rates only, not dated/day/time overrides, plan benefits, per-person tariffs or currency conversion. Closed/busy inventory must still be validated at booking allocation; a price quote is not confirmation of availability.

The next staff booking slice must validate the quote/final charge and save its snapshot atomically with allocation and durable retry receipt. No staff create-booking command is delivered here, so end-to-end walk-in minimum enforcement is not yet complete. Membership plan prices and recurring owner approvals are integrated in the membership phase.

Latest integration: POST `/staff/bookings` now validates quotes/final minimums and commits immutable snapshots with shared allocation. See STAFF_BOOKINGS_RUNBOOK.md. Cancellation/blocks/calendar and memberships remain pending.

Run `npm run test:pricing` for focused real-PostgreSQL/API checks and `npm run test:local` for regressions. Do not run these against production.

Verified: strict typecheck and 10 units; full regression 97/97; expanded focused pricing suite 4/4 including explicit-zero pricing and audit-failure rollback. Migration 013 applied successfully to the development database. Restart API to load the pricing routes.
