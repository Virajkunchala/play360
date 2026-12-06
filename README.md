# Play360 integration foundation

Phases 1–4 provide the foundation, shared inventory engine, KheloMore v1 and Playo v2 inbound integrations. Both are implemented and locally verified; external certification is pending and production is gated. Staff login/roles, manual staff commands, UI and a supervised worker are **not implemented yet**. Registry metadata distinguishes implemented adapters from certified ones.

## Prerequisites

Node.js 24 LTS and npm. Normal local setup uses Docker Compose with PostgreSQL 18; an existing PostgreSQL instance also works. Run commands from the repository root. This Windows workspace has Node but no installed Docker/PostgreSQL; npm run test:local can use temporary real PostgreSQL binaries instead.

## Local setup

1. Run npm ci.
2. Copy .env.example to .env. Replace the local PostgreSQL password in both DATABASE_URL and POSTGRES_PASSWORD. Keep APP_ENV=local.
3. Start PostgreSQL using one option:
   - Without Docker: run `npm run db:local` and **keep that terminal open**. It uses the development PostgreSQL binaries already installed by npm, reads credentials/port from DATABASE_URL, and retains data under ignored `.local/postgres-dev/`. This is local development only.
   - With Docker: run `docker compose --env-file .env -f infra/compose.local.yml up -d`.
   - With an existing PostgreSQL installation: start it and ensure the configured user/database exist.
4. In a second terminal, run npm run db:migrate and npm run db:seed. Copying .env alone does not start PostgreSQL.
5. Create the ignored .local directory, then issue a key:
   npm run key:issue -- 10000000-0000-4000-8000-000000000010 10000000-0000-4000-8000-000000000001 local-khelomore .local/khelomore-key.json
6. Run npm run dev. API listens on 127.0.0.1:3000 by default.

Stop the no-Docker database with Ctrl+C; restart with the same command and credentials. Existing clusters retain their original password. The helper never resets data or changes cluster passwords. When switching to Docker later, stop the helper to free port 5432; Docker uses a separate data store, so export/import any data you want to retain.

DATABASE_URL must be the complete connection URL, not a password alone: `postgresql://USER:URL_ENCODED_PASSWORD@127.0.0.1:5432/DATABASE`. If Windows blocks/reserves port 5432, use 5433 in DATABASE_URL; the helper follows that port. The Compose file still publishes 5432, so align its port and URL when switching to Docker.

Read the key privately from the specified file and send it as X-API-Key. Do not paste keys into repository files, screenshots or shared logs. File permissions on Windows follow inherited filesystem ACLs; use your protected local user workspace.

## Available routes

| Method/path | Access |
|---|---|
| GET /health/live | Public process liveness |
| GET /health/ready | Public minimal database/migration readiness |
| GET /foundation/:provider/properties | Key with catalog:read; only authorized properties |
| GET /foundation/:provider/properties/:propertyId/resources | Same property/provider scope; no prices |
| GET /foundation/:provider/properties/:propertyId/availability?date=YYYY-MM-DD | inventory:read key; complete canonical slot grid with provider-authorized rates |
| GET /foundation/:provider/capabilities | Key with integration:inspect; declarations vs implementation |

These are operational foundation routes. KheloMore and Playo wire routes are listed below. An enabled local integration fixture does not establish production readiness or external certification.

## KheloMore integration

Review [the integration harness](docs/engineering/KHELOMORE_INTEGRATION.md) before changing behavior. Base URL: `http://127.0.0.1:3000/integrations/khelomore` in local development; configure HTTPS for partner-hosted sandbox/production.

| Endpoint | Behavior |
|---|---|
| GET /v1/venues | Scoped mapped venues/courts |
| GET /v1/venues/{venue_id}/availability?date=YYYY-MM-DD | Full grid; optional court_ids |
| POST /v1/bookings | Atomic confirmation; 201 first create, 200 original-body replay |
| POST /v1/bookings/{km_booking_ref}/cancel | Whole-booking idempotent cancel |
| POST /v1/blocks | Ordered partial results; 409 only if none blocked |
| POST /v1/blocks/release | Scoped release with block-ID precedence |

The new migration stores venue mappings, original wire responses/customer snapshots and per-key rate counters. Run `npm run db:migrate` if not already applied, then restart the API. Local migrations have been applied in this workspace.

Issue a key with explicit integration permissions (use a fresh private output file):

```powershell
npm run key:issue -- 10000000-0000-4000-8000-000000000010 10000000-0000-4000-8000-000000000001 khelomore-local .local/khelomore-api-key.json catalog:read,inventory:read,inventory:write,integration:inspect
```

Example local discovery/availability, without printing the raw key:

```powershell
$kmHeaders = @{ 'X-Api-Key' = (Get-Content .local/khelomore-api-key.json -Raw | ConvertFrom-Json).key }
$kmBase = 'http://127.0.0.1:3000/integrations/khelomore/v1'
$kmVenue = '10000000-0000-4000-8000-000000000001'
$kmDate = (Get-Date).AddDays(1).ToString('yyyy-MM-dd')
Invoke-RestMethod "$kmBase/venues" -Headers $kmHeaders
Invoke-RestMethod "$kmBase/venues/$kmVenue/availability?date=$kmDate" -Headers $kmHeaders
```

Use the original specification's booking/block bodies with mapped IDs and an in-horizon date. Always use synthetic customer details locally. Prices are decimal INR in wire responses; the API records KheloMore's paid total without rejecting price differences.

`npm run test:khelomore` runs the dedicated suite on a fresh temporary PostgreSQL database, including every supplied certification behavior, concurrency/retry/disconnect scenarios, a rate burst and the 100-call latency sample. `npm run test:local` runs all integration suites; `npm run check` runs typecheck and units.

Rate limit: 20 requests/second per credential, shared through PostgreSQL; 429 includes Retry-After. Existing keys keep their scopes. Pool wait, SQL/read/lock timeouts are bounded; managed transactions have an 8-second SQL budget. No external retries or invented KheloMore status API are used.

Production KheloMore routes intentionally return 503 until certification/activation work is completed. Replay of a cancelled booking currently returns 409 BOOKING_CANCELLED; cancellation-before-create handling and draft block ambiguities require partner agreement. Do not present local test results as go-live certification. HTTP disconnection does not auto-release a confirmed booking; reconciliation still needs the partner's cancellation/refund procedure.

## Playo integration

Use `http://127.0.0.1:3000/integrations/playo/v1` for local tests. Play360's `/v1` implements the Playo v2.0 contract. [Playo integration harness](docs/engineering/PLAYO_INTEGRATION.md)

| Endpoint | Purpose |
|---|---|
| GET /availability?venue_id=...&sport_id=...&date=... | Sport-filtered native slots; boolean available |
| POST /order/create | Atomic batch reservation; orderIds |
| POST /order/confirm | Atomic confirmation; bookingIds |
| POST /order/cancel | Cleanup holds and associated confirmed bookings |
| POST /booking/create | Atomic direct booking on direct-mode integrations |
| POST /booking/cancel | Atomic listed-entry cancellation/refund facts |
| POST /booking/map | Optional booking identity acknowledgement |

First property's Playo integration is order mode; second test property's is direct mode. User-approved **local test settings** are a 300-second hold and one native slot when endTime is omitted. Migration 006 stores typed integration settings, sport mappings and per-entry external identities. It backfills local settings/mappings without resetting existing property data. Sandbox needs explicit settings; production stays disabled until Playo agrees and certification/activation is completed.

Issue a first-property key using a fresh private file:

```powershell
npm run key:issue -- 10000000-0000-4000-8000-000000000011 10000000-0000-4000-8000-000000000001 playo-local .local/playo-api-key.json catalog:read,inventory:read,inventory:write,integration:inspect
```

Local sport IDs are explicit name mappings (`badminton`, `table_tennis`, `cricket`, `snooker`), not assumed numeric IDs from published examples. Example availability:

```powershell
$playoHeaders = @{ 'X-API-Key' = (Get-Content .local/playo-api-key.json -Raw | ConvertFrom-Json).key }
$playoBase = 'http://127.0.0.1:3000/integrations/playo/v1'
$playoVenue = '10000000-0000-4000-8000-000000000001'
$playoDate = (Get-Date).AddDays(1).ToString('yyyy-MM-dd')
Invoke-RestMethod "$playoBase/availability?venue_id=$playoVenue&sport_id=badminton&date=$playoDate" -Headers $playoHeaders
```

Use the supplied order bodies with these mapped IDs and HH:MM:SS times. Each order entry needs a unique string playoOrderId. Confirmation/cancellation receives the returned opaque externalOrderIds; do not substitute Playo order entry IDs. Confirmation returns distinct externalBookingIds. Direct creation uses safe integer playoOrderId and a direct-mode integration. Generic contact defaults are stored as unverified/default contacts; use synthetic customer data locally.

Success is HTTP 200 with string requestStatus "1". Provisional local failures use meaningful HTTP statuses with requestStatus "0" and message. Times with nonzero seconds, ticketing, unsafe numeric IDs and unconfigured settings are rejected instead of rounded or guessed. These restrictions/HTTP policies require partner review before production.

`npm run test:playo` runs the dedicated temporary-PostgreSQL suite. It tests both flows, replay, mixed/failed batches, expiry, refund/map conflicts, cross-provider races, disconnections, timeouts and latency. Run `npm run test:local` for both providers and shared-engine regressions.

The shared service guard limits each credential to 20 requests/second with Retry-After, provisionally using the same targets as KheloMore. Playo has not specified its timeout/rate/retry policies. No outbound refund or status API is invented. Production questions are recorded in the harness, not silently treated as confirmed defaults.

## Shared inventory engine

After pulling this stage, keep PostgreSQL running, run `npm run db:migrate`, and restart the API. Migrations add inventory cells, operation receipts, allocation ownership, closures, events and a PostgreSQL overlap constraint (btree_gist extension). Existing property fixtures/data are preserved.

Pre-generate the first property's configured horizon:

```powershell
npm run inventory:generate -- 10000000-0000-4000-8000-000000000010 10000000-0000-4000-8000-000000000001
```

Availability also creates missing resource-days safely. Already-generated calendar reads use the primary without taking every resource's allocation lock. Expired holds are cleaned on reads/allocations, and `npm run inventory:expire` performs a bounded expiry sweep. Background scheduling/event delivery follows in later phases.

To access the foundation availability endpoint, issue a new read key explicitly:

```powershell
npm run key:issue -- 10000000-0000-4000-8000-000000000010 10000000-0000-4000-8000-000000000001 inventory-read .local/inventory-read-key.json catalog:read,integration:inspect,inventory:read
```

Existing keys retain their original permissions. This read key exposes rates to the provider service context, not to unauthenticated staff or receptionist sessions. There are no public booking mutation routes at this stage; domain commands are exercised through real-PostgreSQL integration tests until partner adapters are implemented.

Engine rules:

- One active allocation per native physical cell, protected by a unique index; cell overlap is also constrained by PostgreSQL.
- Reference mutexes and resource-day locks use deterministic ordering. Separate resources/dates can proceed independently.
- Creation and batch confirmation/cancellation are transactional. A conflict or invalid entry rolls back the batch.
- Identity receipts retain original ranges, IDs, config-backed cell prices and payment snapshots. Metadata changes do not silently reallocate slots. Terminal mixed retries cannot create a partial new batch.
- Holds require an explicit duration (currently 1–3600 seconds), not an assumed Playo production default. Confirmed order cleanup frees the associated booking. Cancellation/expiry cannot resurrect terminal state.
- Blocks succeed per indivisible requested range, preserve IDs on repeats, and release only the authorized integration's blocks. Supplied block ID takes precedence; stale IDs cannot release replacement blocks.
- Cancellation respects remaining resource closures. Configuration/grid version changes require migration instead of silently rebuilding committed cells.
- Current managed implementation supports exclusive resources, IST and INR. Ticketing, remote inventory, advanced calendar overrides/rate rules and staff authorization are later scope.

Unknown-reference cancellation returns a canonical not-found error. A cancellation that truly arrives before creation, and replay-after-cancel wire responses, still require partner agreement; no tombstone protocol or reconciliation API is invented here. Canonical terminal replay reflects current state, which partner adapters must map under their agreed contract.

## Fixtures and keys

packages/database/fixtures/local.json contains 17 first-property resources and 2 second-property resources in a separate organization. Hours, rates, names and mappings are **synthetic sample configuration**, not actual commercial settings. One second-property resource supports badminton and pickleball with one physical identity.

Fixture validation and atomic seeding preserve a checksum receipt. Re-running unchanged fixtures is safe; changed applied fixtures fail rather than overwrite settings. Production seeding is forbidden. Normal setting activation/edit APIs come in later phases.

First-property integration IDs:
- KheloMore: 10000000-0000-4000-8000-000000000010
- Playo: 10000000-0000-4000-8000-000000000011

Second property:
- Property: 20000000-0000-4000-8000-000000000001
- Playo integration: 20000000-0000-4000-8000-000000000011

Keys use 256-bit cryptographically random secret material, salted/domain-separated fast verifiers and retained legacy scrypt verifiers; raw values exist only in issuance output files. Fast verification is for generated API secrets, not staff passwords. Credential scope is a subset of an integration's allowed properties. Environment/provider/permission checks happen against the database on every request; disabled integrations and expired/revoked credentials stop authenticating. Issue a replacement, test overlap, then revoke the old credential:
npm run key:revoke -- <credential-uuid>
The CLI is a trusted local administration tool, not a public key-management endpoint.

## Verification

For the isolated security/load assessment, run `npm run test:security-load`. It dispatches 100 requests/second across single-key and multi-key profiles, exercises access-control/injection/body/race cases, and saves a sanitized report under `.local/security-load/`. It does not load-test your running development API/database. See [SECURITY_LOAD_REPORT.md](docs/engineering/SECURITY_LOAD_REPORT.md) for findings, measured limits and remaining production checks.

Authentication hardening migration 007 must be applied before the updated API starts serving requests: keep `npm run db:local` open, run `npm run db:migrate` in another terminal, then restart `npm run dev`. API keys remain valid; successful legacy requests lazily upgrade their verifier. Password hashing for future staff users is separate from this random-API-secret scheme.

- npm run check: strict typecheck and unit checks.
- npm run test:local: compile, start temporary real PostgreSQL, run API/database checks and stop it.
- npm run test:integration: use TEST_DATABASE_URL pointing at a dedicated database named play360_test*; schema/fixtures must be disposable test data.
- npm run build / npm start: compile and run without a development server.

Integration checks cover real SQL constraints, migration/seed replay, rollback, key secrets, scoped permissions, cross-property/provider/environment isolation, rotation/revocation, disabled integration and expired credentials. Local test clusters are ignored and retained for diagnosis; no destructive cleanup runs automatically.

The temporary PostgreSQL package is dev-only; Windows binaries may require Microsoft Visual C++ runtime. It never creates OS users. Docker-backed CI avoids this helper.

## Operational boundaries

Owner/manager Financial activity cards and Reports are implemented with migration 018. See [REPORTS_RUNBOOK.md](docs/engineering/REPORTS_RUNBOOK.md) for date ranges, CSV, metric definitions and limits. Walk-in values, membership payments and provider collection/refund facts are separate; settlement/profit and a walk-in cash ledger are not inferred. `npm run test:reports` verifies finance scopes and arithmetic.

The first React staff console is implemented. Run `npm run build:all`, restart `npm run dev`, then open http://127.0.0.1:3000/ . See [ADMIN_UI_RUNBOOK.md](docs/engineering/ADMIN_UI_RUNBOOK.md) for login, local demo-owner password file, hot reload, browser verification and remaining UI scope. `npm run test:ui` is a separate real-browser suite.

Core memberships are implemented: configurable plans/enrolment, paid sales/renewals, owner approval for below-base amounts and future recurring-price revisions. Apply migration 016 and read [MEMBERSHIP_RUNBOOK.md](docs/engineering/MEMBERSHIP_RUNBOOK.md). Enable explicitly per property; no membership booking benefits, automatic payments or refund automation are provided.

Direct staff walk-in bookings now integrate local quote minimums and immutable snapshots with shared inventory allocation (migration 014). See [STAFF_BOOKINGS_RUNBOOK.md](docs/engineering/STAFF_BOOKINGS_RUNBOOK.md). No synthetic partner keys are used; staff calendar/cancellation/block APIs and memberships remain pending.

Local pricing base-rate/quote APIs are implemented with migration 013. See [PRICING_RUNBOOK.md](docs/engineering/PRICING_RUNBOOK.md) and run `npm run test:pricing`. Local pricing does not change partner rates; final walk-in minimum enforcement and transaction snapshots require the upcoming staff booking APIs.

First staff authentication slice: login/logout/current-user, owner/manager-scoped staff provisioning and owner deactivation. Migration 010 is required. See [STAFF_AUTH_RUNBOOK.md](docs/engineering/STAFF_AUTH_RUNBOOK.md) for owner bootstrap, exact-origin/CSRF requirements and remaining lifecycle work. Run `npm run test:staff` for focused security checks. Staff UI and pricing/membership transaction endpoints are not implemented yet.

The operational worker and protected monitoring/reconciliation APIs are implemented. Apply migrations with PostgreSQL running, then start `npm run worker:dev` in a separate terminal alongside the API. See [OPERATIONS_RUNBOOK.md](docs/engineering/OPERATIONS_RUNBOOK.md) for scoped operations keys, health checks, alert acknowledgement, dead-letter retry and the systemd template. `npm run test:operations` verifies this slice against isolated PostgreSQL.

Pool maximum defaults to 5; queries/connects are bounded. Request JSON is limited to 64 KB. Operational response DTOs exclude financial fields. Errors suppress SQL, key and customer details. Database access remains localhost/private; DATABASE_SSL=true requires verified TLS when using a remote database. Migrations run explicitly, not automatically at API startup.

Before public sandbox/production: add contract-specific endpoints, rate limiting, trusted reverse-proxy HTTPS, operational audit, certified idempotency/allocation, monitoring/backup restore and production role/session controls. Do not expose this foundation alone as a certified partner API. GoDaddy deployment is prepared in later phases.

## Context

Read AGENTS.md and docs/engineering/MODULE_MAP.md before implementation. PRODUCT_REQUIREMENTS.md defines product behavior; ARCHITECTURE_AND_IMPLEMENTATION_PLAN.md defines later work. No application deployment or hosting purchase has occurred.



Equipment rentals: in Stock & goods, owner/manager configures hourly rates for badminton/table-tennis equipment. Staff selects a confirmed booking and issues equipment; charge uses booked duration x rate x quantity. Sales and rentals share available stock, and manual returns restore rented stock. Apply migration 023 and restart the API. See [rental runbook](docs/engineering/EQUIPMENT_RENTALS_RUNBOOK.md).
