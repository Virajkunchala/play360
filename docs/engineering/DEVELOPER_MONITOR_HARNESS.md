# Developer monitoring

Confirmed: host-wide monitoring is restricted to explicitly enabled developer accounts. Existing organization owner/manager permissions do not grant it. Use a server-managed staff-user UUID allowlist, empty by default. No browser service key, account self-enablement or tenant-controlled switch. StaffGuard revalidates the live session on each request.

Implementation plan: bounded in-memory five-minute API metrics using registered route templates only; sampled host CPU/available RAM/disk and Node memory/event-loop metrics; aggregate database pool/size and environment worker/queue checks; read-only developer API and sidebar page; privacy/security PostgreSQL tests and responsive browser checks. No migrations, shell commands, raw logs, query strings, customer data, finance, keys, environment dumps or server paths in responses.

Limits: host resources mean the OS visible to this process (not a provider billing API; container quotas not interpreted). API traffic is this API process only, completed/aborted requests in a rolling window, resets on restart; duration samples bounded and not durable. Developer polling/static assets excluded. External proxy failures and a stopped API cannot be diagnosed by its own UI. Backups and TLS expiry are not inferred healthy. No automatic restarts/resizing or external alerts in this slice.
