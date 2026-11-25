# Pricing

Independent channel rules: read CHANNEL_PRICING_HARNESS.md and CHANNEL_PRICING_RUNBOOK.md in docs/engineering. Filter category versions by walk_in/khelomore/playo; never use another channel as a fallback. KheloMore availability resolves current configured tariffs, while incoming partner payments remain independent. Playo rates are local configuration until a documented synchronization contract exists. Preserve quote freshness, immutable receipts and rate administration role checks.

Read docs/engineering/PRICING_HARNESS.md before implementing S2. Local rates/quotes must not silently alter partner cell prices. Membership plan price administration integrates with real plans; quote and transaction snapshot completion are distinct gates.

Membership-only exception: owner may approve a below-base recurring customer/plan amount. Receptionists request approval; cannot self-approve. Reuse that approved amount on subsequent monthly renewals. Walk-in base minimum remains mandatory. Latest STAFF_MEMBERSHIP_HARNESS.md governs these exceptions.

Own editable base/time/day/channel rates, dated overrides and immutable price snapshots. Store integer minor units and convert wire decimals safely. Missing amount differs from explicit zero.

KheloMore available slots require configured tax-inclusive INR prices; incoming payment.amount is booking total and mismatch cannot reject booking. Playo supplies price/paidAtPlayo per entry; do not infer settlement or clubDiscount meaning.

Owner/admin configures walk-in and plan base prices. Receptionists see applicable quotes and enter new walk-in/sale/renewal amounts equal to or above the effective minimum; server rejects lower, missing or stale pricing. Snapshot base, charged amount, currency, version and actor. Receptionists cannot edit completed financial records or base rates. Owners/managers retain scoped administration and financial reports. Test decimal conversion, missing/zero, quote freshness, floors and role boundaries. Read docs/engineering/STAFF_MEMBERSHIP_HARNESS.md.
