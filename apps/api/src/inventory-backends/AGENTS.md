# Inventory backend boundary

Separate authoritative inventory connectors from provider adapters. Route canonical operations using property/backend capabilities; first release implements managed backend.

Managed backend uses shared SQL allocation services, not another inventory algorithm. External mode remains disabled without a real certified connector. Local transactions cannot provide atomicity for remote writes; require remote atomic batches, durable IDs, retry/status recovery and reconciliation. Polling independent writable inventories is insufficient.
