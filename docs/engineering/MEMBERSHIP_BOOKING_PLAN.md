# Membership bookings implementation plan

The calendar reservation, release and District checklist are implemented in migration 034 and the staff console. Enable memberships and add an active plan in **Pricing & plans**. Open a free slot in **Dashboard → Slot details**, choose **Reserve for membership**, select the membership type, and confirm with or without notes. Click the resulting calendar card to view the note or release the slot.

For a batch, choose the date in **Dashboard**, then click **Bulk reserve for membership**. Select a court or table and tick each time slot. Switch courts to add more and review the full selection before choosing the membership type and confirming. A batch can have up to 100 native slots on one date. Gaps stay available. If inventory changes, the affected slots are marked unavailable and the entire request is rejected. Remove those slots or refresh the selection before retrying.

## Confirmed workflow

Receptionists and authorized staff can reserve selected courts or tables for a **membership type**, such as Kids Coaching, Adult Coaching or BT Membership. Several people can hold the same type of membership. Staff select the type on the calendar and reserve the court for that group without selecting a customer or subscription, checking individual expiry dates, or tracking attendance. Membership sales and renewals continue through the existing workflow.

Example. Reserve Court 1 for Kids Coaching on Tuesday from 6 to 7 PM. The calendar shows **Kids Coaching** and the court has one reservation for that hour. Several participants can play as part of that session. A second reservation cannot take the same court at that time.

## Phase 1 · Reserve and release slots from the calendar

- In the Dashboard slot dialog, provide **Reserve for membership**. Staff select one of the property's membership types and confirm the date, time and resources. Show the type and time on the calendar and in the reservation details.
- Add an optional **Notes** box where staff can enter member names or a short description, such as “Sai and Ravi, practice session.” Save the note with the reservation and show it in the slot details to authorized staff at the property. Accept up to 500 characters of plain text. Names entered here are free text and create no member links or attendance records. Keep notes out of partner payloads and application logs.
- Give owners, property managers and receptionists permission within their assigned property. Reuse the existing membership plan IDs as the selectable types and check property scope, status, operating hours and inventory on the server.
- Save the reservation and its physical allocation in one transaction. Enforce the same conflicts as existing bookings, holds, maintenance and live snooker. If any selected slot is unavailable, return the conflict and preserve existing allocations. Preserve the original result on retry.
- Let staff release the reservation and reopen the slot through the same calendar action. Record the actor, time and membership type for creation and release. Store the type's display name on the reservation for historical review. A reservation has no payment or revenue by default.

## Phase 2 · Verify partner visibility and District handling

- Use the shared inventory so Playo and KheloMore see reserved slots as unavailable and fresh requests fail even if they read availability before the reservation. Preserve their existing contract shapes. Keep membership type and customer details inside Play360. Include a manual District task when this change is released to staff.
- Existing confirmed bookings and valid Playo holds keep their allocations. Release restores availability only where the court is open, the channel is enabled, and no other inventory or channel rule restricts the slot.
- Staff close and reopen the same slots in District's app, then mark the corresponding task complete in Play360. District has no connected API. If a genuine District booking arrives for an already reserved time, flag it for reconciliation without allowing a second allocation.
- Test partner availability, stale partner requests, simultaneous reservation and partner creation, manual release, valid prior holds, and a District conflict using real PostgreSQL. Browser-test a receptionist reserving and releasing a slot. Verify that blank notes work, entered notes display in slot details, and partner and cross-property requests cannot read them. Ship the calendar action and its Playo/KheloMore enforcement together.

## Phase 3 · Optional additions

- Add weekly patterns and date exceptions if staff need repeated sessions. A preview shows each occurrence and any existing commitments. Reopening one occurrence should preserve the rest of the schedule.
- Add a rate for a membership type if the venue later wants paid play at a different rate. Confirm the price basis and scope before enabling it. If timed snooker is added to the workflow, keep its 60-minute minimum, 30-minute extensions at half the session's hourly rate, and the same checks for conflicts and closing time.
- Attendance, per-person capacity, individual booking eligibility and included-hour balances are outside the confirmed booking workflow. Add any of these only if the venue defines a separate requirement.

## Data and rollout

Use the current PostgreSQL database and managed inventory engine. Store the organization, property, environment, membership type, physical resource, time range and audit history. Use the existing database constraints to protect a single physical inventory across all sources. Pilot on one property with one membership type and test the release flow before rollout.

Each same-date batch uses one reservation and one District checklist entry listing every slot. Opening any slot in the batch shows the complete reservation, and the release action confirms the number of slots it will release. Weekly patterns, member rates, and personal allowances remain optional future phases. Staff make the change in District's app before acknowledging it in Play360.
