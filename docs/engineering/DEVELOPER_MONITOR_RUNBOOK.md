# Developer monitor

Read-only UI and API implemented6 November2026. See [harness](DEVELOPER_MONITOR_HARNESS.md).

## Access

Set DEVELOPER_USER_IDS in the API environment to a comma-separated list of explicit staff-user UUIDs. Empty denies everyone. Any malformed entry fails closed. UUIDs come from trusted server administration, never a browser-supplied account selector. Owner/manager status alone grants no access. Staff sessions, live user activity, session expiry/revocation and environment are checked by StaffGuard on each request. Restart after environment changes; the exact authenticated user ID is the grant identity. Do not add this setting to a tenant-editable property configuration.

For the authorized local demo, the verified existing demo owner's ID was added to the private .env. Preview is http://127.0.0.1:3100 with matching temporary STAFF_ORIGIN; port3000 was preserved. Log in with the existing demo owner and choose Developer monitor. These measurements currently describe the Windows development machine. Once deployed on Ubuntu, they describe that API server. Production account IDs must be configured separately.

GET /staff/developer/access returns only enabled for the signed-in account. GET /staff/developer/monitor requires a live explicitly allowed account and returns aggregate observations, without customer contacts, amounts, secrets, file paths or raw request details. Partner/operations service keys do not substitute for a staff session.

## Measurements

- CPU is OS CPU-time delta sampled every5 seconds, not GoDaddy's billing/CPU-credit data. Initial value can be null until sampled. Available cores use Node availableParallelism.
- Host RAM uses Linux MemAvailable when available, otherwise OS free memory (shown explicitly). Container quotas are not interpreted. Disk covers the filesystem containing the application, not every mounted disk. Windows statfs unsupported cases show unavailable.
- API RSS/heap are this process only; they exclude PostgreSQL/worker memory. Event-loop p95 uses the most recent CPU-sampling interval.
- Database size/active connections are database-wide; pool statistics describe this API's pool. Database probe latency includes acquiring a connection. Failures return unavailable rather than underlying SQL errors.
- Worker heartbeats and event-queue counters cover the current APP_ENV across properties. No running heartbeat within30 seconds is flagged; source records are unchanged.
- HTTP metrics use registered route templates and method only, never query strings, raw unmatched paths, headers or bodies. Static successful responses and developer polling are excluded.5-minute counters use second buckets; current routes are bounded to100 plus an aggregate overflow group. At most5000 recent latency samples are retained; full counts and sampled p95 are labelled separately. Success p95 includes responses below400.499 denotes a disconnected client.
- UI polls every10 seconds only when visible and stops on unmount. Server snapshots are coalesced/cached up to5 seconds to limit database work. A403 clears existing metrics. Login after logout resets to Dashboard.

## Partner activity

Open **Developer monitor → Partner activity** to see KheloMore and Playo traffic observed by the current API process. The five-minute counters include requests, HTTP 5xx responses and interrupted requests on matched v1 routes. **No recent traffic** means the process saw no matching requests in that window.

**Last successful booking request** includes KheloMore booking creates or successful replays and Playo direct booking creates or order confirmations. Its timestamp can remain visible after recent traffic ages out and resets when the API restarts. Requests stopped before route matching or at the proxy are outside the partner counts.

Choose **View open alerts** or **View inventory reconciliation** to open the relevant Operations section for the selected property. The buttons require existing property operations access. See the [Operations runbook](OPERATIONS_RUNBOOK.md).

## Limitations

This is live process-local monitoring, not a durable historical metrics store. Restart resets HTTP data, and multiple API processes are not aggregated. It cannot detect its own outage from inside a stopped process. GoDaddy network monitoring, external health checks, alert delivery, backup verification and certificate-expiry checks remain separate. No shell execution, account grants, database repair, booking changes or resize/restart actions are offered in the UI.

## Verification

Backend/UI builds passed. Metrics unit tests2/2; temporary real PostgreSQL monitor checks3/3; KheloMore17/17 and Playo19/19 regressions passed after middleware instrumentation. Live browser checks on local3100 verified real measurements/database probe,360/390/768/1366px containment, forbidden-view clearing and receptionist navigation/API denial. No business records changed; no production deployment or migration.
