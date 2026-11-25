# Operating hours configuration

Plan: versioned owner/manager resource schedule administration, sport-based bulk selection, individual resource overrides, atomic inventory migration safeguards, browser/API verification. Staff sessions only; organization/property derived from live authorization. Receptionists read calendar/catalog but cannot administer schedules.

Immediate changes support opening/closing HH:mm IST, native slot minutes and resource active status. Closing 00:00 ends the business date; hours crossing midnight are unsupported. Validate positive duration, full native-grid alignment and all selected IDs. Sport grouping selects physical resources; never duplicates inventory for multi-sport resources.

Use expected property configuration version. Lock property/configuration against inventory writers, clone all schedules to the new configuration version and preserve immutable old snapshots. Change config.version in JSON alongside DB version. Regenerate only unallocated future changed grids; unchanged future cells retain IDs/allocations and move to current version. Never alter historical cells or financial receipts. Reject grid changes when selected resource has any allocation history today/future (including cancelled/released); reject deactivation with active future allocations. Scheduled effective dates/advanced commitment migration remain later scope.

Mapped resources require explicit partner-coordination acknowledgement before activation. This is staff confirmation, not automatic partner notification or certification. Slot-duration changes can invalidate configured tariffs; user must resave channel rates before advertising availability. Invalidate prior quotes through config version, not by rewriting completed prices.

Store selected before/after values, actor, timestamp and acknowledgement in schedule audit plus staff audit; rollback everything on error. Keep current role/access change serialization. No global downtime switch, external message, provider enablement or production bypass.

Verify scope/roles, bulk atomicity, stale versions, invalid grids, midnight/24h, no-op, missing schedules, committed allocation protection, generated-grid replacement, unaffected resource booking identity, quote staleness, rollback and browser interaction.
