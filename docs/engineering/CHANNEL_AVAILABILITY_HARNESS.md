# Channel availability engineering harness

Calendar restriction overlay: Dashboard has Show channel restrictions, unchecked by default; users check it to display the badges. Published channel-policy badges appear on affected mapped native slots without changing physical status or walk-in actions. Slot popup shows reasons, revision and a link to channel rules. District labels distinguish manual pending from staff acknowledgement (never externally verified). Dates/property/refresh replace old results; load errors must not claim no restrictions. Staff-only read endpoint `/staff/properties/:propertyId/channel-availability/calendar-restrictions?date=YYYY-MM-DD` uses canonical salesAllowed and scoped actual integration mappings. No policy, booking or allocation writes are performed by this overlay.

Status: planned, not implemented. Read the [requirements and endpoint/edge-case matrix](CHANNEL_AVAILABILITY_REQUIREMENTS.md) and [implementation plan](CHANNEL_AVAILABILITY_IMPLEMENTATION_PLAN.md) before changing configuration, inventory, adapters or UI for this feature.

Confirmed user decisions: manual weekly/date/time-specific closure and reopening for new Playo/KheloMore sales; honour existing valid holds until original expiry; District manual checklist; walk-ins unchanged. No automatic demand-based reopening.

Enforce these rules during implementation/review:

- Channel sales eligibility is separate from physical inventory, operating hours, mappings, rates and integration enablement. No dummy booking, physical block, fake payment or duplicated inventory to prefer a channel.
- Default rules preserve current behavior. All reads/writes/overrides are tenant/property/environment/integration scoped; owner/assigned manager edit, receptionist read only.
- Date overrides beat weekly rules; ambiguous same-tier overlap is rejected. Rules apply to target booking dates/times, with native-grid alignment and explicit midnight handling.
- Fresh allocation and policy selection must serialize transactionally against policy edits, including default-open/no-policy creation. Preserve existing shared-engine constraints, batch rollback and bounded lock/statement budgets.
- Authorized durable replay precedes fresh-policy checks. Do not change successful IDs, existing expiry, terminal state, payment snapshots or request hashes with policy version changes.
- Existing valid holds can confirm until original expiry. Cleanup/cancellation/map remain usable under closure; reopening never overrides real bookings/holds/blocks/closures or disabled modules/providers.
- Preserve provider-specific shapes, full grids and actual ownership. KheloMore commercial-closure serialization and cancellation reopening exceptions require partner agreement. Playo boolean unavailable is the proposed projection; transport/denial/freshness semantics remain externally unconfirmed.
- District has no outbound API. Local acknowledgement is staff-reported action, never verified synchronization. Continue recording genuine external bookings under shared physical conflict checks even if advisory District sales policy is closed.
- Keep the shared calendar physically accurate; source booking counters and financial reports must not count policy rules as bookings/holds/payments. UI must explain rule inheritance and preview affected scope.
- Test real PostgreSQL policy/save/create/replay/expiry/cleanup races plus all affected partner endpoints and unauthorized/foreign access. Browser-check editing, manual reopen, stale versions, role restrictions and mobile layout.
- Never deploy a policy-ignorant old build with fresh partner creation enabled while persistent closures exist. Preserve history and cleanup; gate new sales operationally during rollback.

No external communication, deployment, account purchase, production enabling or automatic provider-listing update is authorized by these documents. Record actual implementation/verification separately when development is requested.
