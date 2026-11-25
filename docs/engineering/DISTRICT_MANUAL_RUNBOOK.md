# District manual workflow

Apply migration 020 with PostgreSQL running, build npm run build:all and restart the API. No fixture reset or partner key is needed. Sign in as owner, scoped manager or receptionist and open District bookings.

## Staff entry

Enter the District reference exactly, app/email notification source, customer name/mobile, total prepaid amount in INR and resource/date/time ranges. Times must align to native grids. End 00:00 means midnight on that date. Add/remove ranges before submission; allocation is all-or-nothing. The offlineBookings property module must be enabled for new entries.

The booking reference is unique per organization/property/environment/District source. Same canonical ranges and customer/payment/notification payload recover the existing booking; changed details conflict. A replay after cancellation returns cancelled, never rebooks. Ambiguous submission failures retain the original body while this form remains mounted. Do not navigate away and create a different reference without checking the register after an uncertain outcome.

Conflicting entries are rejected without a booking record or allocation. Staff resolves them against District; unresolved review status applies to recorded bookings, not an automatic inbox of failed entry attempts. No app/email messages are read automatically. Before entry, District and Play360 calendars can disagree.

## Register, cancellation and reconciliation

Receptionists see reference, ranges, notification source, booking/review status. They cannot see historical amounts/notes or cancel/reconcile. Owners/managers see reported amount and reconciliation details, edit review status with a version check and record District cancellation reason. Cancellation releases all ranges atomically, retains original reason/actor/time, resets review status to needs_review and preserves original collection. Repeat cancellation is idempotent. Disabled sales preserve existing cleanup/history.

Checked means staff compared the record with District; it is not verified remote status. Unresolved notes support follow-up. Neither cancellation nor reconciliation initiates a refund or proves payment/settlement. Contact/refund processing remains outside this workflow.

## APIs

- POST /staff/bookings/district: propertyId, reference (max64), slots (1..100; resourceId/date/startTime/endTime), customer{name,mobile}, reportedMinor (nonnegative integer), notificationSource (app/email). INR/District collector are fixed facts of this workflow, not user-selectable impersonation fields.
- GET /staff/bookings/district?propertyId=...&limit=30&after=UUID: max100 rows, nextCursor. Refresh starts from first page; ID cursor ordering is deterministic, not chronological. Role-scoped projections omit contact and restricted finance.
- POST /staff/bookings/district/:id/review: expectedVersion, state (needs_review/checked/unresolved), note (max1000). Owner/manager only.
- POST /staff/bookings/:id/cancel: reason required for first District cancellation (max1000). Owner/manager only. Reuses existing staff cleanup route.

All use staff cookies/CSRF/origin and live assignment checks. No District service credentials, partner registry entry or outbound calls.

## Reporting and release

Owner/manager reports expose districtCollectionsMinor and districtCancelledValueMinor separately from walkInBookedMinor and partnerCollectionsMinor. Source analytics display District (manual); daily CSV appends District collection/cancellation value columns. Reported collections are recorded on booking confirmation's IST event date, cancellation value on cancellation event date. No inferred refund/net settlement. Existing resource utilization includes real District allocations.

Worker activity and inventory anomaly reconciliation label District correctly. The manual review register is separate from engine allocation anomaly reconciliation.

Migration 020 is additive except replacing the manual reference index to include source. Pre-020 apps do not filter source and cannot safely operate alongside District rows; use a compatible release or forward fix rather than downgrading blindly. Historical data is preserved.

Tests: npm run test:local includes dedicated district.test.ts plus both partners/staff/reporting/worker; npm run test:ui covers the browser workflow; npm run check verifies strict types/unit checks. Tests use temporary real PostgreSQL and synthetic contacts.

14 October 2026 evidence: all 119 backend API/real-PostgreSQL tests, all 9 browser tests and 11 units passed; backend/UI strict builds passed. Migration 020 applied successfully to the configured persistent local database. Restart API/worker to load the new code. No District contact, integration, marketplace synchronization, public deployment or refund performed.


Latest District entry decision: remove the payment-amount input from the staff UI. Migration 024 permits unknown reported amounts (SQL NULL), never fabricated zero. API accepts omitted/null reportedMinor; previously recorded numeric amounts and their retry hashes remain unchanged. Owner register labels unknown amounts as not recorded; reports sum known amounts only and count District bookings lacking amounts. Booking allocation, customer/reference checks, cancellation and reconciliation are unchanged.

Verification: builds/typechecks passed; District PostgreSQL/API suite 6/6, financial reporting 4/4 and browser suite 14/14 passed. Migration 024 applied to the configured local database. Existing numeric payment history preserved; new UI entries omit amount and store NULL.
