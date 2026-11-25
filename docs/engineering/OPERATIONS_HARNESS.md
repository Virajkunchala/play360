# Operational backend harness

Scope: supervised local/VPS worker, durable internal event projections, monitoring, database alerts and non-financial reconciliation APIs. This is not partner refund reconciliation or a staff login implementation.

Staff booking provenance: operations with no partner integration carry staff property/actor/environment. Event projection, queue reads and reconciliation must include them using explicit staff environment/source; never drop staff allocations through an inner partner join. Operational responses remain nonfinancial.

## Implementation plan

1. Add event retry state, idempotent property activity, worker heartbeat, property alert settings/issues and separate scoped operations credentials.
2. Expire due holds with shared resource-day and operation state locks, scoped to APP_ENV. Confirmed inventory is never released by background expiry.
3. Consume event rows using FOR UPDATE SKIP LOCKED and savepoints. Commit projection and delivered_at together. Retry with bounded exponential backoff; poison events enter dead letter after five attempts and appear in alerts.
4. Monitor worker health, queue lag, overdue holds and allocation/state consistency. Reconciliation observes one SQL snapshot; it does not repair confirmed inventory or claim to know marketplace refund state.
5. Expose paginated status/activity/alerts/reconciliation APIs behind X-Operations-Key, with organization/property/environment scopes and read/manage permissions. Partner keys are rejected. Return no contact, customer, payment, rates or raw wire payloads.
6. Provide foreground/local commands and Linux systemd supervision templates; test duplicate/concurrent delivery, rollback/restart, expiry races, stale worker readiness and scoped views before deployment.

Alerts are durable internal records with open/acknowledged/resolved lifecycle and recurrence deduplication. No outbound email, webhook, Slack or partner message is sent. Delivery channels require later configuration/authorization. Heartbeat-outage monitoring must run outside the worker; protected status and local worker health endpoints expose the outage even when no worker can persist an alert.

## Safety invariants

- Event processing reads current operation state, not stale event intent. It never allocates inventory, confirms a booking or initiates a financial effect.
- A historical booking.confirmed event can project current_state cancelled; it must not resurrect inventory.
- Event IDs/property IDs are idempotency identities. Failed projection rolls back before recording retry state; restart/concurrent workers cannot duplicate activity.
- Property configuration switches do not suppress cleanup. Worker environment boundaries apply even if databases contain multiple environments.
- Operations tokens are random service/admin credentials, not human passwords or replacement staff roles. Preserve scope in keys, queries and acknowledgements; every response is an explicit non-financial projection.
- Process readiness means recent successful DB/worker progress. A dead-letter event remains visible but does not cause a restart loop.
- No secrets, customer fields or raw PostgreSQL errors in worker logs or reports.

## Verification

Completed local verification: strict typecheck, 10 unit tests and 83 real-PostgreSQL/API tests passed, including 11 operational cases. Worker foreground readiness/graceful shutdown and one-shot exit were exercised with real processes. Linux systemd installation and external alert delivery were not performed.

Real PostgreSQL tests must cover two workers, poisoned event retry/dead letter, rollback/redelivery, disabled integration cleanup, correct environment, expiry/confirmation contention, partial allocation mismatch, recurrence/ack/resolution, stale heartbeat and operations API unauthorized/cross-property/permission/payload cases. Runtime checks cover one-shot and supervised foreground startup/shutdown. systemd files are templates, not an actual GoDaddy deployment.
