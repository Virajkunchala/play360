# Inventory engine

Own native cells, occupancy, closures and canonical availability. Allocate one active owner per physical cell using DB constraints and deterministic locking. Expand ranges into native cells; reject duplicates/overlaps and off-grid intervals before side effects.

Use half-open intervals and property timezone/business date. KheloMore end 00:00 means end-of-date midnight; crossing beyond midnight must be split. Pre-generate cells for configured horizons; grid versions must not overlap.

All managed channels use this engine. Availability reads primary for immediate read-after-write; do not serve stale TTL inventory or replica reads. Cancellation releases only its owned allocations and respects remaining closures. Test concurrent channels, multi-cell rollback, midnight and full-grid ownership.
