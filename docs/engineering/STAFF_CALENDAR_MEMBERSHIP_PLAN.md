# Staff calendar, cleanup and membership delivery harness

Implementation update: staff calendar/cleanup/blocks and core membership plans/enrolment/sales/renewals/owner approvals/recurring-price changes now exist. MEMBERSHIP_RUNBOOK.md documents actual APIs and limitations. Booking benefits/quotas, refunds, member resource rates and UI remain unimplemented.

Confirmed: owner/manager directly cancel staff bookings and create/release maintenance blocks; receptionists read calendars and create walk-ins but cannot execute cleanup/block commands. Owner changes to recurring membership prices apply only to future renewals. Historical transaction prices/validity remain immutable.

## Staff implementation plan

1. Staff calendar GET property/date projects native cells and live occupancy without financial/customer payloads. Include partner and staff ownership; preserve generated grids and closure priority.
2. Staff cancellation/release targets only explicitly owned staff operations, never partner orders. Recheck current session and manager role transactionally; use shared resource-day locks before operation-row locks. Repeats return the original terminal state and do not free newer occupants.
3. Maintenance creation is property-scoped all-or-nothing, with a reference and explicit slot ranges. Shared generation/expansion/conflict/closure checks and allocations apply. Require staffBlocks module for new blocks; disabled modules retain cleanup.
4. Audit actor/action/property and durable events with allocations/state in the same transaction. No finance side effects or inferred refund is issued by cancellation.
5. Real PostgreSQL checks cover receptionist denial, unknown/foreign/partner IDs, repeated cleanup, live calendar, closure retention, disabled modules, races and rollback.

## Membership plan and remaining delivery

Implement property plans with editable calendar-month duration/base price and optional explicit member-resource rates, then member enrolment, paid sale/renewal receipts and owner-only below-base approval. Configure real benefit definitions before enabling benefits; no unlimited-play/usage quota assumptions. Server module checks retain existing entitlement history and cleanup.

Sales/renewals are scoped idempotent transactions. Pending approval grants no entitlement. Approval commits validity/price/actor snapshots and effective recurring agreement; reject produces no entitlement. Reuse agreement across later same-customer/plan renewals even if plan base increases. Further reduction requires fresh owner approval. Active renewal starts at expiry; expired renewal starts at business date. Calendar-month arithmetic clamps to valid end-of-month dates and requires leap-year/timezone tests.

Owner price changes affect future renewal requests only. Snapshot pending request base/plan/agreement version and reject stale approval decisions for refreshed review; never rewrite completed receipts. Fully paid activation is the current interpretation recorded in LOCAL_OPERATIONS_DELIVERY.md. No payment gateway, automatic charging, transfers, cross-property benefits or marketplace price changes.

Sequence after staff calendar/cleanup: membership schema/strict contracts; plan/member administration; direct fully-paid sale/renewal; owner request approval/rejection; recurring agreement revision; isolated race/date/security tests; runbook and full regression. Membership endpoints are not implemented by this document. Graphical calendar and all UI remain separate work.
