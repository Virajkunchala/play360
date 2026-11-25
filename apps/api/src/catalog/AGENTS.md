# Catalog

Operating-hours staff API/UI is implemented; read docs/engineering/OPERATING_HOURS_HARNESS.md and OPERATING_HOURS_RUNBOOK.md before schedule edits. Preserve versioned atomic activation, property locking against allocation, today/future history protections, current-version quotes, immutable audit and partner-coordination acknowledgement. Do not delete allocations to enable a grid change or retag historical cells. Advanced committed-grid migration and future-dated schedules remain separate scope.

Own properties, physical resources, sports associations, versioned schedules and closures. Stable IDs are scoped to owning organization/property. A resource supporting multiple sports keeps a single inventory identity.

First-property counts are seed data, not domain constants. Resource duration/grid/hours/horizon are editable. Preserve future allocations when changing active dates or schedules; coordinate partner mapping changes before activation. Test inactive resources, ownership and multi-sport conflict-domain preservation.
