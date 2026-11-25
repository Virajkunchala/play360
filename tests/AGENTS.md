# Verification

Prefer behavior and invariants over implementation-mirroring tests. Inventory/concurrency tests use real PostgreSQL with independent connections, deterministic barriers and isolated fixtures. Assert exactly one conflicting allocation and full rollback.

Contract tests preserve actual Playo/KheloMore fixtures and semantics; local checks are not partner certification. Security checks cover direct endpoint calls, ID-only cross-property operations and financial nested/export/event leaks. Test receptionist new price entry versus denied finance reads/edits.

Use two property profiles and cross-sport sharing. Load tests cover both keys >=10 requests/second each, full-grid reads, mutations and retries; track stated latency targets. Never run against production without explicit authorization. Report unavailable tooling/dependencies honestly.
