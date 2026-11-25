# Independent channel pricing harness

Status: channel storage, staff administration/UI and KheloMore availability consumption implemented with migration 019. See CHANNEL_PRICING_IMPLEMENTATION_PLAN.md and CHANNEL_PRICING_RUNBOOK.md for delivery and setup. Playo marketplace synchronization is unsupported by the supplied contract. Decision confirmed by the user on 14 October 2026. This supersedes the proposed shared walk-in/partner base-price default.

## Required behavior

- Each property configures three independent channels: walk_in, khelomore and playo. Each sport/category has separate weekday and weekend amounts for each channel. Editing one channel must not affect another.
- Prices are property-scoped editable data, not global constants or per-property code. Sport/category labels and resource assignments come from the catalog. Physical resources continue to share one allocation conflict domain.
- Owner/admin UI must explicitly select property, channel and sport/category and show both amounts, currency, native slot duration and configured weekend days. Example matrix: BT walk-in weekday/weekend, BT KheloMore weekday/weekend, BT Playo weekday/weekend. Example amounts are not production defaults.
- Owners administer their organization. An admin means an explicitly authorized staff permission, not a new implicit global role. Existing assigned-property manager administration remains the baseline unless changed by the user. Receptionists cannot edit rates or browse partner price administration/history; they retain applicable walk-in quotes and entered charges at or above the walk-in floor.
- Initially retain configured property weekend days (current default Saturday/Sunday) consistently across channels. Channel-specific weekend calendars, dated overrides and peak windows are later scope. Resolve the slot business date in property timezone, never server/browser timezone.
- Amounts are tax-inclusive INR minor units for the current supported backend. Distinguish missing configuration from explicitly configured zero. Reject ambiguous sport/category assignments and mixed native durations rather than silently assuming an hourly or per-person rate.
- No implicit fallback between channels. Walk-in prices are not partner prices; schedule/cell prices are not a permanent hidden fallback. Legacy fixtures need an explicit reviewed migration/setup operation before activating the new resolver.

## Provider contracts and financial facts

- KheloMore availability GET /integrations/khelomore/v1/venues/:venue_id/availability returns its applicable configured channel rate in each available slot's price. Date selects weekday/weekend internally; do not add invented weekday_price/weekend_price wire fields.
- KheloMore booking payment.amount remains the partner-reported collected total. Never reject a valid allocation solely because this differs from our configured KheloMore rate. Do not collect or refund it again locally.
- Playo configuration is independent. Review the supplied availability contract before exposing a configured rate: do not add price fields to availability if the documented response does not define them. Keep incoming booking price, paidAtPlayo, discounts and cancellation price/refundAtPlayo as separate provider facts. Cancellation price is not the original booking tariff. Any outbound price synchronization requires a documented partner API and separate scope.
- Store the applicable configured channel-rate version/basis separately from incoming partner amounts where useful for audit; never overwrite original provider payload facts. Replays retain their original receipt and financial snapshots regardless of current rate changes.
- Staff quotes and allocation commit must use the same walk-in version and existing stale-quote policy. Future available slots resolve current channel configuration without blindly reusing inventory_cells.price_minor. Rate edits do not rewrite historical booking/payment/refund facts or create new inventory grids.

## Storage and API rules

- Extend/reuse existing versioned category pricing after inspecting migrations; do not create a competing walk-in price store. Proposed key: organization, property, channel, sport/category, version. Validate category/resource relations and native duration.
- Writes use staff sessions and CSRF/origin checks; never expose partner keys in frontend. Derive organization and property permissions from authentication, including ID-only reads/writes.
- Activate weekday/weekend pairs atomically with expected-version checks; record actor, channel, property, old/new version and timestamp in scoped audit. Recheck permissions during the transaction. No customer contacts or secrets in audit/errors.
- Rate administration must be possible before enabling partner bookings; configuring rates never enables uncertified production integrations. Disabled channels preserve historical records and cancellation/cleanup rights.
- Missing rate must fail explicitly for the requested channel; never advertise an accidental zero or make incoming KheloMore payment equality a booking requirement. Agree and test the missing-rate behavior for partner creation independently from availability.

## Implementation sequence

1. Inspect current sport pricing schema/resolver and both partner contracts. Document actual Playo rate-consumption capabilities and existing legacy data.
2. Add channel-scoped versioned storage/contracts with constraints and an explicit legacy migration strategy. Keep deployment backward compatibility and rollback limitations documented.
3. Implement authorized read/save/activation APIs; preserve current walk-in floor, quote and membership behavior.
4. Add the channel selector and weekday/weekend matrix to Pricing & plans, with explicit missing/active states and local form errors.
5. Connect KheloMore availability to the channel resolver. Integrate Playo only where its documented contract consumes these rates; otherwise label configuration as not externally synchronized.
6. Verify real PostgreSQL/API and browser behavior; update provider harnesses/runbooks and actual implementation status. Production certification remains pending.

## Acceptance checks

- Six distinct amounts for one category (three channels times two day types) remain independent after edits and reloads.
- Two organizations/properties remain isolated; receptionist and unauthorized staff writes fail server-side and restricted partner rate fields stay out of their payloads.
- Weekday/weekend, IST date boundaries and midnight resolve correctly; native duration, mixed grids, missing rates and explicit zero are covered.
- Already-generated future cells return the current KheloMore configured tariff; historical receipts, collections/refunds and original replay IDs/amounts remain unchanged.
- Concurrent rate activation rejects stale writes; concurrent walk-in price edit/booking obeys existing quote-refresh and atomic allocation rules.
- KheloMore payment mismatch still confirms otherwise valid inventory; Playo payload schemas and refund semantics remain unchanged.
- Rate edits never duplicate resources or bypass cross-channel inventory conflicts, disabled modules or production gates.
- UI clearly distinguishes configured Playo rates from actual marketplace prices where no synchronization contract exists.
## Channel pricing implementation — 14 October 2026

Migration 019 and owner/scoped-manager UI/API now configure independent weekday/weekend rates for walk_in, khelomore and playo. Walk-in resolver filters its channel; KheloMore availability resolves current configured channel rates even for previously generated cells. Existing partner payment/replay and allocation semantics remain unchanged. Playo rates are stored locally with an explicit unsynchronized notice because its supplied availability contract has no price field. Earlier pending statements are historical; see CHANNEL_PRICING_RUNBOOK.md for setup, actual contracts, missing-rate behavior and rollback compatibility. Partner production remains gated.



## Planned channel availability (manual reopen) ? 25 October 2026

Requirements/design only; no policy implementation or production activation. Read [CHANNEL_AVAILABILITY_REQUIREMENTS.md](CHANNEL_AVAILABILITY_REQUIREMENTS.md), [CHANNEL_AVAILABILITY_HARNESS.md](CHANNEL_AVAILABILITY_HARNESS.md) and [implementation plan](CHANNEL_AVAILABILITY_IMPLEMENTATION_PLAN.md). User confirmed configurable Playo/KheloMore new-sales closure and manual date/time-specific reopening, District manual checklist, walk-ins unchanged, and honouring existing valid holds until original expiry. Keep physical inventory/blocks separate, preserve receipts/cleanup/finance and existing pricing/hours/mappings. KheloMore commercial-closure status/ownership and post-cancel behavior plus Playo error/freshness semantics require explicit partner UAT; do not claim the supplied contracts already define them.
