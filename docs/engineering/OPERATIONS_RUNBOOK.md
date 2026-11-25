# Operational backend runbook

## Local startup

Keep `npm run db:local` running in terminal 1. In terminal 2 run `npm run db:migrate` (includes migrations 008 and 009), then `npm run dev`. In terminal 3 run `npm run worker:dev`. The worker does not need the API process to expire holds or deliver internal events.

`npm run worker:once` performs one bounded cycle and exits; a failed cycle exits nonzero. Continuous workers retry failed cycles. Use Ctrl+C for graceful shutdown.

Worker health binds localhost only on port 3001: `/health/live` checks the process and `/health/ready` requires successful progress within 30 seconds. An external monitor should poll readiness/status; a stopped worker cannot persist its own outage alert. Do not publish worker health directly on the internet.

## Protected operations APIs

Create an independent operations credential:

```powershell
npm run ops:key:issue -- 10000000-0000-4000-8000-000000000000 10000000-0000-4000-8000-000000000001 local-operations .local/operations-key.json operations:read,operations:manage
$headers = @{ 'X-Operations-Key' = (Get-Content .local/operations-key.json -Raw | ConvertFrom-Json).key }
Invoke-RestMethod http://127.0.0.1:3000/operations/status -Headers $headers
```

For read-only monitoring omit the permissions argument. Keep the output file private; issuance refuses to overwrite existing files. `npm run ops:key:revoke -- <credential-id>` revokes access. These trusted CLI credentials do not implement human staff roles.

GET routes under `/operations`: `status`, `activity`, `events`, `alerts`, `reconciliation`. All accept optional `property_id`; list routes accept `limit` (1–100). Activity uses `after_id` and `after_property_id` returned by its previous page. Undelivered events use `after_id`; their safe IDs/error codes support diagnosis and retry. Alerts accept `state=open|acknowledged|resolved`.

POST `/operations/alerts/<uuid>/acknowledge` and `/operations/events/<event-id>/retry` require operations:manage and are audited. Retry only accepts dead-letter events after their cause has been repaired; it does not change bookings. Acknowledgement does not resolve the underlying inconsistency. Partner credentials cannot access these routes.

No operational response includes contacts, customer metadata, rates, payment details or partner wire payloads. Activity state is the state when processed, not a live booking view. Reconciliation compares local declared cells and ownership; marketplace payments/refunds require partner data and remain uncertified.

## Alerts and configuration

Internal alerts cover outbox lag, dead letters, overdue holds and allocation inconsistencies. Defaults per property: outbox lag 60 seconds, expiry lag 30 seconds, pending limit 100. Change with:

```text
npm run ops:configure -- <organization-id> <property-id> <outbox-lag-seconds> <expiry-lag-seconds> <pending-event-limit>
```

Events retry up to five attempts with bounded exponential backoff, then remain visible for review. Projection and delivery marking commit atomically. Concurrent/restarted workers cannot duplicate property activity. Expiry uses the allocation engine's locks and never expires confirmed bookings. Environment scopes apply even to disabled integrations.

Worker configuration: `WORKER_POLL_MS` (default 2000), `WORKER_BATCH_SIZE` (50, max 100), `WORKER_SCAN_MS` (30000), `WORKER_HEALTH_PORT` (3001). Reconciliation scans at most 1000 anomalies per cycle; at that limit automatic resolution is suspended to avoid hiding unscanned issues. Polling over 30 seconds is incompatible with the readiness window.

## VPS preparation

[play360-worker.service](../../infra/play360-worker.service) is a Linux systemd template, not an installed deployment. Adjust the service account, release directory and node path. Use a private `/etc/play360/worker.env` with database/environment settings, apply migrations before restarting, and supervise the API separately. Keep PostgreSQL private. Check restart, journal retention, readiness monitoring and backup restores on the actual VPS before production.

Alerts currently remain in PostgreSQL/API responses. External notification destinations, a graphical dashboard, staff login and GoDaddy installation remain later work.

## Verification

`npm run check` verifies types and units. `npm run test:operations` uses isolated real PostgreSQL for worker lifecycle, concurrency, retry/rollback, environment isolation, alerts and scoped API tests. `npm run test:local` includes all normal API/database regressions. No tests reset the development database.
