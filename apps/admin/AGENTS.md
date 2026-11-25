# React staff console

Stock & goods implements current balances, owner/manager item/purchase/adjustment/import/export/history and receptionist sales only. Preserve shared inline form errors and original body/reference after ambiguous transaction submission. Purchase costs stay out of receptionist UI/payloads. Booking-linked badminton/table-tennis rentals now support configurable hourly rates and manual returns; deposits remain deferred; see docs/engineering/GOODS_STOCK_HARNESS.md.

Pricing & plans selects independent walk-in/KheloMore/Playo channels. Ignore stale channel/property loads, preserve per-channel versions and never expose partner price administration to receptionists. Clearly label Playo pricing as locally configured and not synchronized under the current contract. See docs/engineering/CHANNEL_PRICING_HARNESS.md.

Membership-only below-base amount shows pending owner approval; never display a completed sale until approval commits. Later monthly renewals display the approved same-customer/plan amount. Further reductions require fresh approval. Walk-in floors remain mandatory.

Property switcher respects authenticated assignments; backend remains authorization authority. No hardcoded resources, rates or provider IDs.

Receptionist forms show applicable configured minimum and accept equal/higher walk-in, membership sale and renewal amounts; no walk-in approval step. Backend enforces the floor. Show member validity and active/expired renewal dates; keep historical finance/revenue reports restricted. Owner/manager screens configure base prices and show authorized finance. Read docs/engineering/STAFF_MEMBERSHIP_HARNESS.md. Operators retain existing request-only policy.

Disabled modules cannot be actionable; retain operational history/cleanup views. Show pending versus confirmed clearly. Handle inventory conflicts by refreshing, never silently confirming. Contract errors are user-readable without keys/customer-data dumps. Build static assets outside production VPS where possible.
