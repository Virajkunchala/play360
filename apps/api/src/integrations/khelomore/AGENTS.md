# KheloMore v1 adapter

Read docs/engineering/KHELOMORE_INTEGRATION.md for the dedicated review/plan, draft ambiguities, timeout/rate policies and verification matrix before edits.

Read root khelomore-venue-partner-api-spec.md. Ignore unknown fields. Preserve snake_case, HH:mm, IST, INR and spec HTTP/error envelopes. Full availability grid includes owner/ref and price for available cells. Other channels serialize held_by partner; keep real internal source.

Create atomically: 201 exact status confirmed; identical ref/slots replay 200 original IDs; changed slots 409 IDEMPOTENCY_CONFLICT. Keep reference uniqueness at least 90 days. Booking ID <=36, block ID <=20, venue/court IDs <=64.

Whole-booking cancel is idempotent; unknown ref is 404 BOOKING_NOT_FOUND. Price differences cannot reject booking. Block batches return ordered per-range partial results and existing IDs on repeat; 409 only if none succeeded. Release only scoped KheloMore blocks; explicit block ID wins over time and stale IDs must not release newer blocks.

Meet specified latency/rate targets; 429 needs Retry-After. Play360 hosts sandbox with one venue/two courts and runs every certification case including 15a locally. Late create/cancel/replay and multi-cell block ambiguity need agreement; local scans alone cannot establish partner refund state.
