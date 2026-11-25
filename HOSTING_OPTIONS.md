# Play360 hosting options

Researched 11 October 2026. Recommendation only; no account, infrastructure or purchase created.

## Recommendation

### Selected provider and first-property sizing

User selected GoDaddy VPS. Initial property: 4 badminton courts, 4 table-tennis resources, 1 cricket resource and 8 snooker tables = 17 physical resources. Actual operating hours/durations remain configurable; 24-hour operation is a sizing scenario, not a confirmed calendar.

Revised recommendation: start with Linux 2 vCPU/4 GB for one property if production is isolated from builds/load tests and the implemented workload passes certification. Run reverse proxy/static UI, NestJS API, lightweight worker and PostgreSQL with bounded pools/log retention and tested off-server backups. Prefer 4 vCPU/8 GB for additional headroom if also hosting an isolated sandbox or expecting substantial availability polling. 4 vCPU/16 GB is not justified by the stated inventory alone and has the same CPU count as the 8-GB option.

17 resources x 24 hours = 408 resource-hours/day. This equals 408 one-hour sellable units only with 24-hour operation and one-hour slots. At 30-minute slots it is 816 native cells/day; 16-hour operation with one-hour slots gives 272. A booking may consume several cells/resources, so native-cell capacity is not a booking count forecast. At 408 actual bookings/day, average creation volume is about 0.0047/second; availability calls, retry bursts and concurrent mutations determine peak load.

Validate at least 10 requests/second per partner key (20 aggregate if both keys are active), mixed full-venue reads and writes, and a provisional 50 requests/second short burst. These are load-test targets, not measured VPS capacity. Check availability p95 <=1.5 seconds/p99 <=3 seconds, mutations p95 <=3 seconds, no overselling, no memory exhaustion and no accumulating worker backlog. Monitor CPU, memory, disk latency and lock waits; optimize contention/query plans before buying RAM for a locking problem. Upgrade to 8 GB if measured headroom or peak latency warrants it. More RAM does not eliminate the single-server failure domain.

Verified advertised first-three-year-term monthly equivalents: 2 vCPU/4 GB INR 1,299; 4 vCPU/8 GB INR 2,699; 4 vCPU/16 GB INR 3,299. Confirm actual billing/renewal/taxes before purchase. Earlier Render recommendation below is retained as the comparison rationale; the selected provider is now GoDaddy VPS.

For a small team without an assigned server administrator, prefer paid Render services for the first-property pilot: React static site, NestJS API, separate worker and managed PostgreSQL in one region. Singapore is an available region; measure actual provider latency before activation. This is an engineering judgment based on supported service types, not an uptime guarantee.

If staying entirely with GoDaddy is a priority, use a Linux VPS and retain PostgreSQL. A 2-vCPU/4-GB machine is an initial sizing candidate, subject to load tests. Assign ownership for patching, process restarts, database backups and restores. One server is a single failure domain.

Keep development local initially. Create paid sandbox infrastructure when partner testing begins and production separately when certification is ready. Hosting selection does not require changing the application's multi-property model or technology stack.

## Compared products

| Option | Verified price/configuration | Play360 fit | Remaining consideration |
|---|---|---|---|
| GoDaddy Node.js via eligible web-hosting plan | Economy advertised INR 219/month for first 3-year term; app publication requires an eligible plan/slot | React and Nest supported; managed MySQL advertised | PostgreSQL would need another service and verified connectivity; dedicated worker support/capacity not established |
| GoDaddy Linux VPS | 2 vCPU/4 GB/100 GB advertised INR 1,299/month for first 3-year term; higher reference price INR 2,249 | Full-stack install through root access; run API, worker and PostgreSQL | Self-management, off-server database backups, exact renewal/monthly checkout and available region |
| Render paid services | API 1 CPU/2 GB: USD 25/month; small worker: USD 7; PostgreSQL 1 GB: USD 19 plus storage | Explicit managed API/worker/Postgres support | Approximately USD 51 compute base; workspace fees, storage, traffic, taxes and sandbox extra |
| DigitalOcean Droplet | Regular basic 2 vCPU/4 GiB: USD 24/month | Full-stack VPS candidate without GoDaddy's advertised multi-year commitment | Self-management; backups/storage additional. Managed PostgreSQL is a separate service |

USD amounts are left in USD because card exchange rates and fees vary. Prices are observations, not checkout quotes. GoDaddy's INR 1,299 x 36 = INR 46,764 advertised VPS base for the 3-year term before tax/add-ons; this is not a monthly-billing quote. Confirm renewal pricing and billing period at checkout.

Render's USD 51 is the sum of selected component rates, not a complete production invoice or a guarantee that the smallest database/worker meets the workload. A second small paid sandbox would add approximately USD 33 compute (USD 7 API + USD 7 worker + USD 19 database), before storage/workspace charges. Larger resources or high availability cost more.

DigitalOcean managed PostgreSQL pricing has announced changes effective 15 October 2026 for new accounts. Do not build a long-term budget from the currently advertised entry plan or assume its old standby-node options remain available. Verify post-change availability before selecting that combination.

## GoDaddy findings

GoDaddy currently advertises Node.js on its web-hosting products, so a blanket statement that shared hosting cannot run Node.js would be inaccurate. Its Node.js product describes Node 22, React/Nest support, HTTPS, app deployment and managed MySQL. Economy/Deluxe/Ultimate provide published app slots according to its FAQ.

MySQL is not a substitute we should silently use for the existing PostgreSQL design. The PostgreSQL constraints/queries and concurrency verification would need review if changing engines. Node hosting plus an external PostgreSQL and worker is possible only after validating plan behavior; support is not established by the marketing page alone.

GoDaddy VPS advertises root access and Linux choices, making installation of the chosen stack feasible. Advertised infrastructure uptime does not guarantee our application/database uptime. Snapshot backup descriptions on the page vary; confirm retention/schedule and maintain tested database-aware backups outside the server.

## Deployment shape

```text
Domain/DNS (GoDaddy or another registrar)
  app.<domain>       -> React UI
  api.<domain>       -> NestJS API
                         -> PostgreSQL over private/TLS connection
                         -> outbox processed by worker
  sandbox-api.<domain> -> isolated API, database and credentials
```

Use an always-on paid backend for partner certification and production. Render free web services sleep after inactivity and free databases expire after 30 days; these do not fit live booking latency or durability requirements.

Before purchase/activation: verify the total checkout/renewal cost, service region and provider latency, worker restarts and hold expiry, private/TLS database access, backup restore, deployment rollback, per-key rate limiting and sustained partner load. Keep separate environment credentials and data. Domain registration, email/SMS and operations labor are separate costs. These deployment checks are part of the existing implementation plan.

## Sources

- [GoDaddy Node.js product and FAQ](https://www.godaddy.com/en-in/hosting/nodejs)
- [GoDaddy India web-hosting prices](https://www.godaddy.com/en-in/hosting/web-hosting)
- [GoDaddy India VPS prices and capabilities](https://www.godaddy.com/en-in/hosting/vps-hosting)
- [Render pricing](https://render.com/pricing)
- [Render compute plans](https://render.com/docs/compute-plans)
- [Render regions](https://render.com/docs/regions)
- [Render free-tier limits](https://render.com/docs/free)
- [DigitalOcean Droplet prices](https://www.digitalocean.com/pricing/droplets)
- [DigitalOcean PostgreSQL pricing and upcoming changes](https://docs.digitalocean.com/products/databases/postgresql/details/pricing/)
