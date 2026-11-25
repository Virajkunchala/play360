# Orders and holds

Own reservation state and expiry: HELD -> CONFIRMED / CANCELLED / EXPIRED. Lock reference/order and cells consistently for confirm/cancel/expiry. Conversion preserves occupancy.

Do not choose Playo hold TTL as a confirmed contract. Use explicit test configuration and disable production flow until expiry agreed. Expiry worker and hot allocation path resolve stale holds transactionally. Confirm after expiry cannot silently reacquire.

Playo order cancel must also cancel associated confirmed entries. Durable idempotency and identity mappings preserve original IDs; delayed callbacks never resurrect terminal state. Test replay and confirm/cancel/expiry races.
