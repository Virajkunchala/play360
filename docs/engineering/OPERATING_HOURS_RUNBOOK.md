# Courts and operating hours

Read OPERATING_HOURS_HARNESS.md and [Sport and court setup](COURT_CATALOG_HARNESS.md). Apply migrations, run `npm run build:all` and restart the API. Open Courts as owner or assigned-property manager. Receptionists cannot administer these endpoints.

## Delivery plan and implemented behavior

1. GET staff schedules with active property configuration version, all resources, sport groups, current hours/duration/status and mapping flag.
2. Bulk/single-resource PUT validates live staff access, expected version, complete schedules and native grid. It clones the whole property's schedules into a new configuration version and audits before/after values.
3. Inventory migration rejects protected history, deletes only future changed-grid cells without allocations, retains unchanged future cell/booking IDs under the new version and leaves historical cells/prices/receipts unchanged. Availability lazily generates the new free grid. Existing quotes require refresh.
4. Owner/manager UI selects a sport group or individual courts/tables, changes opening/closing/native duration/status, acknowledges partner coordination and activates atomically.
5. API, inventory-race and browser verification precede local migration/restart. Future-dated activation and migration of booked grids remain separate work.

## UI workflow

- Select sport group to select all matching physical resources, or select individual table rows. A multi-sport resource appears once and remains one conflict domain.
- The first selected resource supplies initial form values; the displayed values apply to every selection. Review them before a bulk save, especially if current hours differ.
- Times are IST HH:mm. Closing 00:00 means end-of-date midnight; opening 00:00 and closing 00:00 support 24 hours. Overnight windows such as 22:00–06:00 are unsupported. Total open minutes must divide exactly by slot duration.
- Active means eligible for booking when available, not currently free. Inactive closes new booking availability.
- Partner-mapped changes require the coordination checkbox. This records staff acknowledgement; no notification is sent. Arrange the advance notice required by the partner externally.

## Safety boundaries

Hours/duration changes are blocked if a selected resource has allocation history today or later, including cancelled/released/expired allocations. No booking/history is deleted to bypass this restriction. Choose a resource with no such commitments or plan a separately reviewed migration. Deactivation is blocked with active future allocations; cancellation/cleanup stay available. Unselected resources keep their existing allocations and schedules.

Any pre-existing future grid/configuration mismatch or missing resource schedule blocks activation rather than silently repairing it. An administrator must resolve that configuration. The operation changes property config version, so even unselected-resource outstanding quotes need refreshing; completed snapshots stay unchanged.

Changing duration makes old category rates incompatible. Review/resave walk-in and partner pricing after aligning all category resources; mixed-duration categories cannot activate one ambiguous category rate. Missing/incompatible KheloMore rates fail availability instead of advertising invented prices. Financial and marketplace-reported facts are not recalculated.

## Staff APIs

- GET /staff/properties/:propertyId/schedules
- PUT same path: expectedVersion, resourceIds (1..100 unique scoped IDs), openingTime, closingTime, slotMinutes (1..1440), active, partnerAcknowledged.
- Success: version and changed count. Identical values are a no-op. Stale version/protected history/coordination failures are 409; invalid grids are 422; role/tenant checks remain authoritative.
- Immutable schedule versions and resource_schedule_changes retain actor, time and selected before/after values. staff_access_audit records activation. Any audit failure rolls back the entire change.

Production partner certification/gates remain unchanged. No remote schedule synchronization is implied. Backups/operational rollback must preserve version and cell consistency; do not manually roll config version back over migrated cells.

Verification on 23 October 2026: all 125 real-PostgreSQL/backend tests, 10 browser tests and 11 units passed; strict backend/UI builds passed. Tests cover bulk/single edits, permissions, expected versions, quote invalidation, cell identity preservation, history protection, audit rollback and a partner-booking race. Normal local db:migrate attempt reported PostgreSQL unreachable, so migration 021 remains pending on the user's persistent database. Temporary test databases were migrated successfully. No external notification, certification or deployment occurred.

Local first-property badminton setup: C1-C4, 24-hour operation, 60-minute slots, active configuration v3. Read-after-write staff catalog and calendar verified all four have 24 hourly cells, from 12:00 AM through 11:00 PM-12:00 AM. Names are property data; stable internal/partner IDs are preserved. No code migration or restart required; refresh the UI.
