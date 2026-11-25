# Play360 repository instructions

## Read before changing code

- Read PRODUCT_REQUIREMENTS.md for behavior, ARCHITECTURE_AND_IMPLEMENTATION_PLAN.md for design/backlog, and HOSTING_OPTIONS.md for deployment context.
- Read the nearest AGENTS.md in every directory you change; scoped instructions supplement these root rules.
- Read docs/engineering/CONTEXT.md and docs/engineering/WORKFLOW.md when starting an implementation task. Use docs/engineering/MODULE_MAP.md to find module ownership.
- User instructions take precedence. Latest confirmed decisions supersede earlier proposals; do not revive manager approval for receptionist walk-ins or the earlier Render preference.
- Foundation, managed inventory, KheloMore v1, Playo v2 and the operational worker/APIs are implemented. Both partners remain externally uncertified with production gated. Staff auth/manual commands and UI remain unimplemented. Read the dedicated integration and OPERATIONS_HARNESS.md documents in docs/engineering; do not infer functionality from directories. Linux supervision is a template, not a deployed service.

## Product baseline

First React staff console is implemented and locally browser-tested; read docs/engineering/ADMIN_UI_HARNESS.md and ADMIN_UI_RUNBOOK.md before UI changes. Scoped staff catalog/read-only operations gateway use staff sessions; never put service keys in frontend. Complete remaining screens/benefits and production checks are separate scope.

Play360 is a configurable multi-property integration product. Organization is the security tenant; property is a location; resource is a physical court/table/turf. Start with one production property and two isolated test properties. The first property has 4 badminton courts, 4 table-tennis resources, 1 cricket resource and 8 snooker tables. Hours, grids, rates and IDs are editable data, never constants in business logic.

Use TypeScript/NestJS, React, PostgreSQL, a modular monolith and a separate lightweight worker. GoDaddy Linux VPS is selected; 2 vCPU/4 GB is a proposed initial size pending load tests. No infrastructure has been purchased.

## Invariants

- Goods stock purchases/sales are implemented independently of court inventory; read docs/engineering/GOODS_STOCK_HARNESS.md and GOODS_STOCK_RUNBOOK.md. Rentals/deposits are deferred by user decision. Preserve property/environment-scoped nonnegative balances, atomic immutable transactions/audit, durable references, restricted purchase costs, explicit opening stock and reviewed CSV import/export.

- Below-base membership transactions require owner approval; approved same-customer/same-plan amount carries into monthly renewals and survives plan base changes. Owner agreement changes affect future renewals only. Walk-in floors remain mandatory. Core membership APIs are implemented; see MEMBERSHIP_RUNBOOK.md. Booking benefits/quotas/refund automation remain unimplemented.

- Derive organization/property scope from authenticated access. Validate all ID relationships, including ID-only partner operations. Scope jobs, exports, receipts and caches.
- One physical resource has one inventory conflict domain across sports and channels. Every managed write uses the shared allocation engine.
- Confirm only after an atomic database commit; booking batches are all-or-nothing. KheloMore block batches have separate partial-success rules.
- Database constraints protect allocation and external-reference uniqueness. Never rely on a prior availability read, process-local mutex or cache to prevent conflicts.
- Preserve API contract field names/types, idempotency and provider-specific errors. Never invent unspecified partner retry/expiry behavior as a production default.
- Receptionists see applicable base rates, confirm walk-ins and sell/renew memberships. Their entered amount cannot be below the owner/admin-configured base, enforced server-side. Active renewals extend from expiry; expired renewals restart from renewal date. Reports/unrestricted historical finance remain owner/manager access. Operators remain request-only. Read docs/engineering/STAFF_MEMBERSHIP_HARNESS.md.
- Optional modules are enforced on the server. Disabled modules preserve existing records/cleanup. Core memberships resolve versioned membership_settings overrides over baseline config; default disabled until explicitly configured. Member booking benefits and actual external inventory connectors remain later scope.
- Never log keys, raw customer contacts or unrestricted financial payloads. Keep secrets outside source and fixtures.

## Working rules

- Preserve unrelated user changes. Make focused, reviewable changes within the requested scope; avoid code forks per property or speculative abstractions.
- Update relevant contracts, migrations, tests and context alongside a behavior change. Record meaningful design decisions in docs/engineering/DECISIONS.md.
- Use existing tooling after bootstrap; inspect package scripts before running checks. Do not invent commands or claim checks passed when unavailable.
- Run meaningful tests for affected behavior. Inventory/identity/security changes require real-PostgreSQL or API integration checks as appropriate. Documentation-only changes need link/consistency checks.
- Local edits, fixtures and verification can proceed within authorization. Do not interpret these files as permission to buy hosting, deploy publicly, contact partners or send messages.
- Ask only for genuinely missing decisions; implement independent authorized work meanwhile. No blanket approval is required for ordinary implementation.
- Final handoff states changed behavior, verification and unresolved limitations. See WORKFLOW.md.
