# Background worker

Use durable transactional outbox with idempotent handlers, bounded retry/backoff and observable failures. Jobs include tenant/property and aggregate/version context. Check ownership/current state before applying delayed events.

Expire holds under the same locks as booking mutations. Redelivery cannot duplicate finance or release newer allocations. Disabled modules do not suppress necessary cleanup. Do not confirm bookings asynchronously after returning success.

Test restart, duplicate delivery, stale release and expired-hold backlog. Run as a separately supervised lightweight process/container on VPS; log masked metadata and measure lag.
