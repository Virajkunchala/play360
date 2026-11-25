# Channel availability implementation plan

Status: planned, not implemented. Authority: [requirements and edge cases](CHANNEL_AVAILABILITY_REQUIREMENTS.md). No default weekend restrictions, dummy bookings, schema changes or API behavior changes are applied by this documentation task.

## Phase 1 — settle behavior and contracts

- User confirmed first-scope channels and valid-hold grandfathering; preserve those decisions and record remaining partner wire/ownership questions.
- Read canonical createBatch/createProviderEntries/transition behavior, both adapters and staff District paths before choosing insertion points. Distinguish existing receipt replay from fresh entries and new sales from cleanup/admin blocks.
- Prepare exact current-versus-proposed wire fixtures for every endpoint listed in the requirements. No new required partner fields or guessed polling/retry protocol.

Deliverable: approved local rules, endpoint contract matrix and explicit external UAT blockers.

## Phase 2 — scoped policy storage and resolver

- Add property/environment/channel policy heads and immutable versions; rules contain recurrence/date/time/resource scope, action and reason. Version/audit FK relationships enforce tenant/property ownership.
- Defaults preserve current open behavior. Configure policy without retagging inventory cells, changing physical schedules, creating allocations, changing membership/pricing or enabling integrations.
- Resolver uses target booking date/time, explicit precedence and native-cell alignment; reject same-tier overlap ambiguities. Safe first-head creation and stale-version handling are mandatory.
- Define rollback compatibility: an old build that ignores policies must not silently resume closed-channel sales. Gate new sales through operational ingress/integration controls during rollback; keep authorized cleanup working. Do not drop rules to downgrade.

Deliverable: migration, canonical resolver and real-PostgreSQL tests for defaults, scoping, date/midnight logic, overlaps, atomic saves and version races.

## Phase 3 — atomic booking eligibility and adapter projections

- Enforce fresh-sale policy in the shared allocation transaction, after authorized replay classification and before allocation. Lock the committed policy version against edits with a reviewed global lock order.
- Preserve pure replay, batch atomicity, terminal identity, payment snapshots and bounded failure behavior. Grandfather valid holds only under the confirmed policy; expiry/cleanup always retain existing semantics.
- Overlay physical free cells in partner availability; preserve actual occupancy/ownership and full native grids. KheloMore closed-state mapping is provisional until partner agreement. Do not require available-slot prices for policy-denied cells; reopens still require valid channel rates.
- Leave KheloMore physical block/release semantics and Playo cleanup/map identity behavior intact. Do not block recording an existing District external fact solely because its advisory sales rule is closed.

Deliverable: API tests for every endpoint, all identity/ownership/replay cases, close/create and reopen/sell races, missing-row policy races, lock timeout rollback, authorization and cross-environment isolation.

## Phase 4 — owner/manager console

- Build Channel availability weekly schedule and date-specific override editor, bulk court selection, effective preview and explicit manual reopen/remove actions.
- Show mapped/unmapped resources, native-grid/timezone validation, current policy version, affected existing holds/bookings and independent physical status.
- District panel tracks pending manual close/reopen acknowledgement per rule revision; never promises sync. Walk-ins remain independent in initial scope.
- Reuse existing form errors, AM/PM controls and ordinal dates; receptionist policy view excludes edit and finance fields.

Deliverable: browser tests for weekly close, one-weekend reopen, held/booked preservation, stale edits, limited roles, property switch and responsive layout.

## Phase 5 — release and sandbox UAT

- Run affected PostgreSQL and provider regression suites, UI typecheck/build/browser checks, then mixed availability/mutation latency checks on disposable databases. Compare existing partner latency targets; do not claim VPS capacity from local tests.
- Apply additive migration locally, keep rules inactive/default-open, configure an explicit test property and verify read-after-write behavior. No production enablement or external communication is authorized by this plan.
- Sandbox tests must include stale partner availability followed by a denied create, pre-close hold confirmation, identical retry after closure, cancellation while closed, explicit physical block/release and reopening only free inventory.
- Document actual results, rate/mapping completeness, partner confirmation status and rollback/recovery procedure in a runbook. Production remains gated until separately authorized/certified.

Success: an owner can manually restrict/reopen a channel for selected booking dates without fake occupancy, while every channel still shares one physically safe allocation domain and original bookings/payment identities remain correct.
