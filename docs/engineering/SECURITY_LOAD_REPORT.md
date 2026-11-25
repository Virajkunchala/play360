# Local security and 100-rps load assessment

Date: 11 October 2026. Scope: isolated localhost API and temporary PostgreSQL. This is a targeted engineering assessment, not an independent penetration-test certification or a VPS capacity guarantee.

## Results after fixes

| Scenario | Requests | HTTP outcomes | p95 / p99 | Timeouts |
|---|---:|---|---|---:|
| KheloMore, one key, 100 offered rps | 300 | 79 success / 221 rate-limited | 63 / 110 ms | 0 |
| Playo, one key, 100 offered rps | 300 | 80 success / 220 rate-limited | 24 / 35 ms | 0 |
| KheloMore, ten keys, 100 offered rps | 500 | 500 success | 25 / 31 ms | 0 |
| Playo, ten keys, 100 offered rps | 500 | 500 success | 27 / 39 ms | 0 |
| Mixed partners, ten keys, 100 offered rps | 500 | 500 success | 27 / 35 ms | 0 |
| Known selector / wrong secret, 100 offered rps | 300 | 300 unauthorized | 7 / 8 ms | 0 |

Samples dispatched approximately 100 requests/second; ten-key profiles completed approximately 99.9 requests/second. Each accepted-capacity sample lasted five seconds. Single-key samples deliberately exceed the configured 20 requests/second quota. Counts span fixed-second windows, so a three-second sample can intersect four windows. These 429 responses are expected protection, not application failures.

100 simultaneous competing booking attempts produced exactly one confirmed booking and one active physical-cell allocation; other requests conflicted or were admission-limited. This is an inventory-race test, not proof of 100 successful booking writes per second across independent resources.

All five security/load groups passed. No observed 5xx or request timeouts in the six measured profiles. Normal regression checks passed: nine units and 72 PostgreSQL/API tests, including legacy-key upgrade and immediate revocation.

## Findings and remediation

1. **Authentication CPU/queue hotspot:** baseline repeated scrypt for every request. Ten-key 100-rps samples completed only 65–71 rps and had p95 2.0–2.6 seconds, above the availability target. Fixed by a salted, domain-separated SHA-256 verifier with constant-time comparison for server-generated 256-bit random API secrets. Every request still reads current database revocation, expiry, environment, permissions and property scopes. No raw-key or authorization cache introduced.
2. **Legacy credential compatibility:** scrypt verifier retained. A valid legacy request may lazily upgrade its fast verifier; invalid secrets cannot upgrade it. Revoked/expired credentials remain denied. This fast scheme is only for CSPRNG API secrets; staff passwords must use a password-hardening algorithm. Imported human-chosen API secrets are not supported.
3. **Authentication admission:** expensive/queued authentication previously had no concurrency bound. Added a per-API-process cap of 16 in-flight verifications with 429/Retry-After. This complements the database-shared per-key quota; it does not replace ingress flood protection.
4. **Response hardening:** added no-store, nosniff, DENY framing and no-referrer headers; removed framework identification header. Helps avoid cached authenticated views and content misinterpretation.

Migration 007 adds the nullable fast verifier. The local development database was stopped when migration application was attempted; run db:migrate with PostgreSQL running before restarting the updated API. Existing raw keys remain usable after migration and valid-request lazy upgrade; rotation is still supported.

## Security scenarios exercised

- Missing, malformed, wrong-provider, wrong-secret and revoked API keys.
- Foreign property access and narrower same-integration scopes (existing regression tests include ID-only confirm/cancel/map).
- SQL-like opaque ID treated as data, without SQL/error details returned.
- Mass-assignment attempts cannot overwrite authenticated organization/integration or booking state.
- Read-only credentials cannot create bookings.
- Tested customer/key values absent from booking/error responses.
- 64-KB body cap, partner error envelopes and security headers.
- Rate limits with Retry-After, per-key isolation, wrong-secret pressure and competing allocations.

No authorization bypass or injection was observed in these tested scenarios. This does not establish absence of all vulnerabilities.

## Reproduction and evidence

Run npm run test:security-load. It creates a fresh temporary database and API port, generates synthetic keys/customer data, tests only loopback, and stops its processes afterward. No development/production database or external provider is targeted. Report JSON excludes keys, customer fields and connection strings; files are retained under ignored .local/security-load/.

- Baseline artifact: .local/security-load/report-1791730489527.json.
- After-fix artifact: .local/security-load/report-1791730704504.json.
- npm audit --omit=dev reported zero known production dependency vulnerabilities at the time of this assessment. That is an advisory lookup, not a source-code audit guarantee.

Normal test:local excludes the heavy load suite. Load generation, API and PostgreSQL share the developer machine; measurements include generator overhead and native scrypt/Node process CPU, but not separate PostgreSQL process CPU. RSS rose to approximately 285 MB by the final sample; these short runs do not establish absence of memory leaks.

## Remaining work before production

Repeat representative sustained/soak tests on the actual GoDaddy VPS, with an external generator and independent-resource mutations. Assess deployed TLS/proxy/firewall rules, request/connection limits, backup/restore, secret handling and incident monitoring. Staff sessions/roles and browser UI are not implemented yet and were not assessed. Partner certification/draft policy acceptance remain required; production routes remain gated.
