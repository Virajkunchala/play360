# Play360 partner API handoff

Prepared 5 November 2026. Share each provider's guide only with the relevant integration team.

- [KheloMore API](KHELOMORE_API.md): six inbound endpoints, examples, authentication, errors, idempotency and UAT questions.
- [Playo API](PLAYO_API.md): seven inbound endpoints, order/direct flows, identity mapping, errors and UAT questions.

These are developer handoff drafts for sandbox review, not production certification. Real hosts, keys and mapped IDs are supplied privately during onboarding; sample values are not live configuration. Keys must never be committed to these documents. No staff-facing or other product APIs are included.

## Handoff checklist

1. Fill in each provider's assigned sandbox origin and mapping sheet outside this template; exchange keys securely.
2. Agree flow/expiry/timeout/error decisions explicitly; do not convert local test defaults into production policy.
3. Exercise discovery/availability/create/replay/conflict/cancel, and provider-specific block/release or confirm/map flows.
4. Verify narrow-key isolation, key rotation, size/rate rejection and response-loss recovery.
5. Record partner acceptance before enabling production.

Documentation authority: supplied provider specifications, current controllers/services/contracts and integration harnesses. When behavior needs agreement, the guides say so rather than implying provider approval.

Coverage review: all6 KheloMore and7 Playo endpoints have request/query descriptions and successful response examples. Added explicit cancellation request JSON, block partial-success JSON and supplied KheloMore operational expectations (timeouts, latency, uptime, maintenance, incidents, retention, sandbox setup).27 JSON examples parse and10 POST request examples validate against current request schemas. GET queries and empty cancellation bodies are described separately. API behavior requiring partner agreement remains marked.

Audience boundary: partner guides describe public request/response behavior only. Play360 channel configuration, weekday/weekend pricing administration, internal closures and reopening workflows are documented in the engineering harnesses and are excluded from this handoff.
