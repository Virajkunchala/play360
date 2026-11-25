# Deployment and operations

Target GoDaddy Linux VPS; sizing candidate 2 vCPU/4 GB, optional 4 vCPU/8 GB headroom. No host has been provisioned. Keep stack portable; expose HTTPS ingress only and private PostgreSQL.

Separate sandbox/production databases, keys and config. Supervise API/worker restart, rotate secrets, bound logs/connections and monitor resources/latency/outbox. Backups must be off-server and restore-tested; VM snapshots alone are insufficient.

Build artifacts in development/CI, not during production load. Use compatible migrations and rollback code without restoring stale live booking data. One VPS is a failure domain; more memory is not redundancy.

Preparing local manifests/runbooks is authorized by implementation scope; these instructions do not authorize buying plans, deploying publicly or contacting partners. Record required environment variables without values. Do not embed credentials in compose files or instructions.
