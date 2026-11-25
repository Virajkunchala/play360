# Channel pricing administration

Implemented with migration 019. Walk-in, KheloMore and Playo use independent sport/category version sequences. Existing category rows migrate to walk_in only. There is no automatic migration of schedule/cell prices into live partner rates.

## Local update and setup

1. Keep PostgreSQL running (npm run db:local in its own terminal if needed).
2. Run npm run db:migrate, then npm run build:all.
3. Restart the API, sign in as owner or assigned-property manager and open Pricing & plans.
4. Select Booking channel, sport/category and weekday/weekend amounts, then Save sport prices. Repeat separately for each channel/category.

Amounts are INR per displayed native slot. All courts in the selected category must have a compatible duration. A partner category containing a multi-sport physical resource is rejected as ambiguous until a primary pricing-category model exists. Current weekend calendars remain category configuration, consistent across that category's channels; channel-specific calendars are unsupported. The UI displays the configured calendar but does not edit it.

## Staff API

- GET /staff/properties/:propertyId/sport-rates?channel=walk_in|khelomore|playo
- PUT /staff/properties/:propertyId/sports/:sport/rate?channel=walk_in|khelomore|playo
- Omitted channel retains walk_in compatibility. Unknown channels return 400.
- PUT body remains expectedVersion, weekdayMinor, weekendMinor, weekendDays; integer minor amounts allow explicit zero. Reads include channel, currency, version and native duration. Missing amounts are null/version 0.
- Owner and scoped manager access only; receptionist administration reads/writes are rejected. Browser uses staff session/CSRF, never partner keys.
- Version mismatches and cross-channel weekend-calendar mismatches return conflict. Activated version rows contain actor/timestamp/amounts; access audit action includes channel. Existing quote/booking floor rules are unchanged.

## Partner behavior

KheloMore availability resolves the latest configured KheloMore amount using each slot's IST business date. Already-generated cells do not freeze the advertised price. Booked/blocked/closed response entries omit the optional price; available entries include the current channel price. Missing/ambiguous/duration-incompatible prices on requested available courts return 503 INTERNAL_ERROR under the existing partner error convention; operational setup must configure every exposed sellable category. Creation remains independent of tariff configuration/payment equality so a paid valid partner request is not rejected solely for its amount. Stored partner payment and original replay receipt are unchanged.

Playo configuration is stored and editable independently, but its supplied court availability schema has no rate field or outbound synchronization API. The UI explicitly labels these rates as local configuration, not synchronized marketplace prices. Incoming price/paidAtPlayo/refund facts remain authoritative provider facts and unchanged.

Fresh synthetic seed databases explicitly provision KheloMore test-category tariffs from the fixture setup; existing fixture receipts do not rewrite user data. Playo and walk-in setup remain explicit. Fixture provenance cannot be used as evidence of production price configuration.

## Deployment compatibility

Apply schema before restarting the new application. Do not roll back to a pre-channel application against a database with partner rate rows: old queries did not filter channel. Retain a compatible application release or forward-fix; preserve financial and version history. Production provider gating/certification remain unchanged.

## Verification

14 October 2026: backend/UI builds and strict typechecks passed; 11 unit tests, all 114 backend real-PostgreSQL/API tests and all 8 browser tests passed. Dedicated pricing (10) and KheloMore (17) suites also passed. Normal local migration attempt reported PostgreSQL unreachable; 019 has not been applied to the user's persistent database. Temporary test databases were migrated successfully. No deployment, external price synchronization or partner certification performed.

Use npm run test:pricing for independent rates, weekday/weekend, existing cells, payment mismatch, missing/zero, stale versions, roles and replay checks. npm run test:khelomore checks existing contracts/latency. npm run test:local checks shared modules including Playo. npm run test:ui verifies channel switching, independent saved amounts, notices and existing staff workflows.
