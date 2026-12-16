# Sport categories, day rates and tracking codes

Confirmed scope: configure walk-in rates once per property sport (BT/Badminton, TT/Table Tennis, Snooker, Cricket), with separate weekday/weekend prices. Default weekend Saturday/Sunday, configurable weekend day arrays (Sunday=0). Retain native-slot pricing; sport resources with different durations reject activation until a supported basis is configured.

Append-only sport rate versions override legacy resource rates for new quotes. Existing resource rates remain fallback until a category is configured; no prices are guessed or copied across courts. Quote snapshot records source, sport, day type, rate version and native-cell minimum. Shared resolver is used for quote reads and booking commit; legacy quotes become stale when category activation changes their source. Completed receipts retain original snapshots and replay before new-price validation.

Resource tracking labels BT01, TT01, SN01 and CR01 are stored separately from physical IDs. Migration backfills existing resources and a database trigger assigns new codes on first sport association with a scoped advisory lock/unique index. Preserve codes after later sport additions and preserve all provider IDs/allocations. Generic sports use RS prefix. Labels are presentation data, not separate inventory.

Plan: migration 017; category list/update API with scoped administration/version checks; shared date resolver; UI category selector and two amounts; code display across schedule/filter/detail; real PostgreSQL weekday/weekend/stale-quote/property cases plus browser workflows. Partner cell prices, memberships and historical booking prices remain unchanged.

APIs: GET /staff/properties/:id/sport-rates; PUT /staff/properties/:id/sports/:sport/rate with expectedVersion, weekdayMinor, weekendMinor and optional weekendDays (default [0,6]). All amounts tax-inclusive INR minor units per native slot. API changes retain existing staff Origin/CSRF/role checks. No hour/per-person conversion is implied.
## Confirmed channel pricing update — 14 October 2026
Walk-ins, KheloMore and Playo require independent owner/admin-configurable weekday/weekend sport/category rates per property. No shared-price default or implicit cross-channel fallback. Preserve provider financial facts, historical receipts, walk-in floors and shared physical inventory. See CHANNEL_PRICING_HARNESS.md for permissions, contract boundaries, migration rules and phased verification. This is confirmed planned work, not implemented channel administration or partner price synchronization.

## Channel pricing implementation — 14 October 2026

Migration 019 and owner/scoped-manager UI/API now configure independent weekday/weekend rates for walk_in, khelomore and playo. Walk-in resolver filters its channel; KheloMore availability resolves current configured channel rates even for previously generated cells. Existing partner payment/replay and allocation semantics remain unchanged. Playo rates are stored locally with an explicit unsynchronized notice because its supplied availability contract has no price field. Earlier pending statements are historical; see CHANNEL_PRICING_RUNBOOK.md for setup, actual contracts, missing-rate behavior and rollback compatibility. Partner production remains gated.

## Snooker table overrides

Owners and assigned managers can use **Pricing & plans → Direct walk-ins → Snooker → Snooker table prices** to set or clear both hourly rates for an active Snooker table with a 60-minute grid. Lookup order for Snooker walk-ins is table override, sport default, then legacy resource rate. The Snooker walk-in configuration determines weekend days, with Saturday and Sunday used when no sport default exists. Every edit or removal appends a property-scoped version. A removal stores two null amounts. Zero paise is a configured price.

Migration 036 adds the rate versions and records the explicit table source on new session snapshots. Read and write through the staff table-rate API in [the pricing runbook](PRICING_RUNBOOK.md). Quote read and booking commit both compare the effective source, version and amount so stale quotes are refreshed. Timed sessions keep the rate chosen at Start play through extensions and checkout. Partner pricing continues to use its own channel.

