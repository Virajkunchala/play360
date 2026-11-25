# Local operations delivery harness

Status: executable development sequence, not a completion claim. Read STAFF_MANAGEMENT_HARNESS.md and STAFF_MEMBERSHIP_HARNESS.md for permissions and confirmed rules.

Implementation update: step 1 delivered password change, self/owner session-revoke, exact-origin CSRF refresh and scoped audit views. Typecheck, 10 units and 92 API/database tests pass. Step 2 invitations/recovery and steps 3–6 remain pending. No new schema migration was needed for step 1.

Latest slice: step 2 invitation/recovery APIs and private local token-delivery CLI are implemented with migration 012. External notification/delivery integration remains unconfigured. Steps 3–6 (pricing, staff booking APIs and memberships) remain pending; do not claim these sections complete.

| Section | Implemented | Remaining |
|---|---|---|
| Staff | Login, provisioning/deactivation, list/detail, assignments, password change/reset, invitations, session revocation, audit | External delivery integration and production owner recovery policy |
| Pricing | Partner amount preservation; local base-rate administration and persisted versioned native-range quotes | Window overrides; final staff booking minimum/snapshot integration; membership plan prices |
| Staff bookings | Direct walk-ins/details, native calendar, owner/manager staff cancellation and maintenance block/release; atomic quote/minimum snapshots and retry | Customer search/check-in and graphical calendar |
| Memberships | Configurable plans, property module activation, members, paid sales/renewals, owner approval/rejection and recurring approved price revision | Booking benefits/member rates/quotas, suspension/refunds, graphical UI |

## Ordered development and gates

Detailed next pricing slice: [PRICING_HARNESS.md](PRICING_HARNESS.md). Start with base-rate administration and native-range quotes; preserve partner prices. Final booking snapshots/minimum enforcement depend on S3, and plan pricing/owner agreements integrate in S4.

1. Complete password change, all-session revocation and safe access audit routes. Use current-password verification, current session checks inside transactions, password/version protection and atomic revocation/audit. Add browser reload CSRF support. Verify API/password/role cases before moving on.
2. Implement invitations/recovery with purpose-scoped single-use expiring tokens, trusted private local delivery and explicit lifecycle tests. No email automatically sent.
3. Add effective property/resource rates and membership plan administration. Rates in minor units, scoped immutable versioned quotes; receptionist cannot edit configurations. Quote aggregation is per native cell/range; zero must be explicit. Rate changes invalidate stale new-sale quotes, not historical snapshots.
4. Add staff calendar and manual commands through a staff actor extension of the shared allocation engine, not fake partner integrations. Atomic allocation/price receipts, idempotency, configured minima, scoped cancellation/block policies and partner races must pass.
5. Add property plans/members and paid sales/renewals. Calendar-month duration/member-rate parameters configurable. Sales/renewals must be fully paid before activation. Owner-approved recurring amount survives subsequent base-price increases until owner explicitly changes it. No automatic collection. Confirm exact initial plan definitions before enabling real sales.
6. Add owner approval requests for below-base membership transactions. Pending requests grant no active entitlement; approval snapshots customer/plan/base/approved amount/actor/effective date. Concurrent approvals/renewals commit once. Active renewals extend expiry; expired renewals start from renewal date. Reuse approved price for the same customer/plan; a further reduction needs new approval. Walk-ins cannot go below minimum.

Each slice updates migrations/contracts/tests/runbooks and records implementation status separately from planned work. Run existing type/unit and real PostgreSQL tests; preserve user data. UI, deployed recovery/security checks and partner certification remain separate gates. No duration/benefit constants belong in business logic. Unsupported benefits stay disabled rather than invented.
