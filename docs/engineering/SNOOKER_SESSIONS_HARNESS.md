# Timed snooker sessions

## Staff workflow

1. In **Courts**, assign the table to Snooker and use 60-minute slots. Set its operating hours.
2. In **Pricing & plans**, select **Direct walk-ins → Snooker** and save the default weekday and weekend hourly prices. Under **Snooker table prices**, choose a table to set both hourly prices for that table. Select **Use default Snooker prices** to remove its override.
3. In **Dashboard → Snooker sessions**, select a table and choose **Start play** when handing it over. Start time comes from the server. Play is billed for at least one hour, including when staff end early.
4. Choose **Extend 30 min** when the customer asks for more time. The displayed amount is based on the session’s original hourly rate. The timer shows **Time up** once the authorized time passes.
5. Choose **End play** and confirm. Use Cash, UPI, Cash + UPI or Record later when Collections is enabled. UPI uses the Snooker mapping or General QR according to the existing routing. The completed charge appears under walk-ins in Bookings and Reports. With Collections enabled at completion, any unpaid amount appears in Collections.

## Inventory and billing rules

- Use one open session per physical table, with scope checked against staff access and environment. Reuse the native allocation engine for every cell intersecting the exact play interval. Booking, hold and maintenance allocations keep precedence. Active sessions appear on the staff calendar as **In play**.
- Add 30 minutes to the previously authorized end time. A conflicting extension fails without changing the timer or amount. A session can end at midnight. Starting or extending past the end of the current operating day is disallowed in this version. Existing advance bookings use the normal calendar flow.
- When time is up, keep the session open. The current and elapsed overlapping cells remain unavailable until End play. Existing later bookings keep their allocations. Staff should end play before the next booking arrives. Elapsed time alone does not increase the charge.
- Snapshot the opening rate and its version. Calculate the total in paise as the opening rate multiplied by authorized half-hours divided by two, rounding the cumulative total half-up to one paise. Later changes to published rates affect new sessions.
- Look up an explicit table override before the Snooker sport rate. Timed play uses the session’s IST start date, and regular staff quotes use the booking date. Both use the Snooker walk-in weekend calendar, which defaults to Saturday and Sunday if the sport default is missing. Advance staff bookings apply the hourly price to each booked native slot. Partner pricing stays on its own channel.
- End in one transaction by releasing allocations, saving the session end time and staff actor, posting the walk-in charge and recording any selected payment. A rejected payment leaves the session open so staff can correct the payment or choose Record later.
- Retrying the same Start or Extend request ID cannot allocate or charge twice. Extend and End require the last seen extension count. A repeated End with the same details returns the existing result without recording another receipt.

## Implementation and verification

- Migration `033_snooker_sessions.sql` adds the timing, rate and staff provenance. Migration `036_snooker_table_rates.sql` adds append-only table overrides and allows sessions to record the table as their rate source. Apply migrations before starting the updated API.
- Staff booking routes use the managed inventory engine. Checkout reuses the staff walk-in payment ledger and the same scope rules.
- The focused integration suite covers timing, concurrent starts, booking conflicts, extension replay, rate changes, payment rollback, receipt replay and overdue release. It uses a fresh PostgreSQL database and synthetic data. Run `npm run build`, then `node dist/scripts/test-local.js --suite=snooker`. For the mobile browser check, build the UI and set `PLAY360_SNOOKER_BROWSER` to the local Chromium or Chrome executable before running that suite.
