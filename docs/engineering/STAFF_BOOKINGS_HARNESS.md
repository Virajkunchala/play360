# Staff quote-to-booking implementation harness

Scope: authenticated direct walk-ins using existing native-cell allocation engine. No synthetic partner integration/key is created. Organization/property authority comes from staff sessions. Owner/manager/receptionist can confirm without manager approval; local offline module must be enabled.

Implementation: staff booking POST and operational detail GET now exist with migration 014, atomic quote/minimum/snapshot integration and staff provenance in worker/operations. See STAFF_BOOKINGS_RUNBOOK.md. Cancellation/block/calendar and membership workflows remain pending.

Latest implementation: staff native calendar GET, owner/manager staff cancellation and all-or-nothing maintenance create/release now exist. Confirmed receptionist direct cleanup/block denial, retained cleanup after module disablement and transactional actor audits. STAFF_CALENDAR_MEMBERSHIP_PLAN.md records remaining membership implementation sequence; those endpoints remain unimplemented.

Plan: add staff operation provenance and durable booking receipt schema; extend shared inventory helpers for staff scope; validate current quote/rate/config and charged minimum within the same allocation transaction; persist immutable price/customer/actor facts; expose POST staff bookings and scoped operational detail; verify lost-response retry, changed payload, stale/expired quotes, rollback and partner conflict races.

Idempotency is property-scoped and includes quote ID, final amount, currency and customer input. Completed replay returns original IDs despite expired quotes or later rate changes. A changed body under the same reference conflicts. A quote reserves no cells. Price snapshots, allocations and receipt either all commit or all roll back. Final price must be at least quote minimum; membership discounts do not bypass walk-in floors.

Use shared resource-day locks, native range generation/expansion, expiry, closure checks and allocation constraints. Worker/activity/reconciliation must retain staff provenance/environment when no partner integration exists. Never leak historical amounts/customer contacts through ordinary detail/activity. Receptionist creation response may show its current entry, but subsequent detail uses operational projection. Owner/manager finance permissions remain separate.

Graphical calendar and customer memberships remain unimplemented. Staff calendar/cancellation/maintenance APIs are now implemented under the confirmed owner/manager policy. No booking should be claimed confirmed before commit. Test real PostgreSQL races, stale quote, below-base amount, module disablement and scoped identity reads using existing scripts; preserve development data.
