# Bookings and cancellations

Read docs/engineering/DISTRICT_MANUAL_HARNESS.md for District prepaid staff entries. Source is manual district, not a fabricated provider integration. Keep source-scoped references, atomic metadata/allocation/event/audit, immutable reported payments and mandatory first-cancel reason. Receptionists create/read operational projections; owner/manager cancel and reconcile. No refund inference or remote synchronization.

Read docs/engineering/STAFF_BOOKINGS_HARNESS.md, STAFF_BOOKINGS_RUNBOOK.md and STAFF_CALENDAR_MEMBERSHIP_PLAN.md. Staff creation/calendar/cleanup/blocks use explicit provenance and shared engine helpers; preserve atomic snapshots/receipt replay. Cancellation/block/release is owner/manager only, never partner impersonation; disabled modules retain cleanup. Memberships/UI remain pending.

Own canonical booking groups/entries, durable receipts, transitions and manual booking commands. Multi-entry creates are atomic; check existing receipt before current availability. Serialize identical concurrent references through unique durable identity.

Receptionists enter new manual price and confirm directly; do not require manager approval. Their response is operationally projected. Operators are request-only; pending requests do not allocate by default.

Cancel only authorized owned allocations and retain identity/history. Provider cancellation granularity is adapter-specific. Preserve cancellation intent for out-of-order messages only under documented semantics; do not invent production errors. Do not release confirmed inventory merely because an HTTP response was lost.
