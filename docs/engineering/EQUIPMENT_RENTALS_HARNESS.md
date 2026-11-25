# Booking-linked equipment rentals

## Confirmed scope — 24 October 2026

The latest request supersedes the earlier blanket rental deferral. Add hourly equipment rentals for badminton and table tennis only. Requested equipment: badminton rackets/bats and shuttlecocks; table-tennis bats and balls. Rentals must link to an existing Play360 booking. Other sports remain unsupported for rentals. Keep generic goods purchases/sales simple and separate.

## Confirmed policy and implementation

Charge = linked booking duration in minutes / 60 x owner/manager-configured hourly rate x equipment quantity. Exact booked duration, no hour rounding or issue-to-return timer. Round the final line once to nearest paise (half up). Shuttlecocks/balls support both sale and rental; staff chooses the goods sale or equipment rental form. Rackets/bats use the same configurable rental catalog. Receptionists can issue/return; owner/manager configures rates. Deposits are omitted from this first slice (stated implementation assumption), with no automated refunds or overtime.

Migration 023 and scoped staff APIs/UI now implement rates, confirmed-booking selection, issue, register and returns. Goods available stock is shared: rental issue moves available to rental_out, sale removes available permanently, return moves rental_out back to available. Quantity limits include issued equipment, so purchases/adjustments cannot overflow a later return. Booking charge covers all ranges on the selected resource/date, not unrelated courts or dates in a multi-entry booking. Staff must choose that resource/date explicitly. Issue is immediate, not a future equipment reservation. A booking cancellation does not return equipment or reverse its charge. Existing issue cleanup remains available with goods/rates disabled.

## Required invariants

- Derive organization, property and environment from authenticated staff access. Validate booking, resource sport and equipment relationships server-side, including partner-originated bookings. A partner reference alone is not authorization.
- Owner/manager configures eligible equipment, quantities and hourly rates; no guessed initial quantities or prices. Preserve stable internal sport identifiers rather than relying on display abbreviations.
- Keep equipment availability separate from court-slot allocation. Issuing equipment never creates or modifies a partner booking, partner payment or court allocation.
- Check available equipment under database locking and constraints. Concurrent issues must never issue the same last unit twice. Goods sales/adjustments must not consume equipment already issued; use a distinct rental pool or an explicit atomic transfer if stock is shared.
- Persist booking link, item/quantity, issue/return state, rate and duration policy snapshots, calculated amount, staff actor and timestamps. Price edits affect future issues only.
- Issue and return use durable idempotency references with payload comparison. Atomic stock/state/audit commits precede success. Repeated return never increases available quantity twice.
- Cancelled bookings must not silently return issued equipment or erase rental charges. Existing issued equipment remains visible for manual return even when rental creation is disabled. Do not add fees, refunds or deposit assumptions without a confirmed rule.
- Validate partial returns, quantities, time boundaries, rounding and integer-paise overflow under the selected policy. No floating-point money calculations.
- Receptionist operational access must not expose unrestricted financial history or purchase costs. Reports distinguish rental charges from goods sales, bookings and any refundable deposits.
- Show validation errors inside the rental form and preserve original submission after an ambiguous response.

## Implementation plan (delivered; verification below)

1. Confirmed example: two-hour booking x INR50/hour x two rackets = INR200. A 90-minute booking x INR50/hour x one item = INR75.
2. Define scoped rental catalog, booking linkage and issue/return state contracts; inspect canonical booking IDs across all four origins before choosing foreign keys.
3. Add an additive migration with tenant/environment relationships, nonnegative stock protection, immutable charge snapshots and unique command receipts.
4. Implement catalog/rates and issue/return APIs with live permissions, atomic balance changes and replay handling. Preserve existing goods behavior and partner contracts.
5. Add equipment actions to booking details and a simple outstanding-rentals view; select equipment/quantity and show the configured calculation before issue. Add explicit return action.
6. Add owner reports/exports for rental charges separately once the charge-recognition rule is defined; do not imply cash collection.
7. Verify with real PostgreSQL: cross-tenant/property/environment denial, unsupported sport, cancelled/foreign booking, last-unit races, replay and changed-payload conflicts, partial/double returns, rollback, rate snapshots and disabled-module cleanup. Browser-check issue/return and receptionist privacy.
8. Document actual commands, migration, verification and remaining limitations in a runbook before marking implemented.

## Verification and limits

24 October 2026: migration 023 applied to the configured persistent local database. Backend/UI builds and typechecks passed; 132 real PostgreSQL/API regression checks, 12 browser checks and 13 unit checks passed. Browser verification includes owner hourly-price configuration and receptionist booking-linked issue/return. No prices, equipment quantities, deposits or external partner calls were invented. Full rental ledger CSV/import, lost/damaged equipment write-offs, deposits, overtime and future equipment reservations are outside this slice.
