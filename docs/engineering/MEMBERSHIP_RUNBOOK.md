# Membership sales, renewals and approvals

Apply migration 016 with PostgreSQL running, then restart the API. All routes use staff sessions, property assignments and existing Origin/CSRF write checks. Owners/managers configure plans; receptionists enrol customers and sell/renew. Only an owner approves/rejects below-base requests or changes recurring agreements.

## Property module and plans

PUT `/staff/memberships/settings` accepts propertyId, enabled and expectedVersion (0 initially). Memberships are disabled unless explicitly enabled. Settings are a versioned property module override, separate from inventory-grid configuration: activating memberships does not rewrite grid versions or partner configuration. The membership service resolves this override over the baseline property memberships setting. Other module/UI consumers must use that effective setting; the existing baseline fixture configuration remains false.

GET `/staff/memberships/settings?propertyId=<uuid>` returns effective enabled/version to assigned staff. Use its version as expectedVersion on administration writes.

PUT `/staff/memberships/plans` accepts propertyId, optional existing id, name, months (1–36 calendar months), baseMinor (integer paise), expectedVersion (0 for new) and active. Amounts are tax-inclusive INR for the supported IST properties. GET `/staff/memberships/plans?propertyId=<uuid>` returns up to 100 active plan quotes with id/version/months/baseMinor/currency. No example plan is enabled automatically.

Plan changes increment version and affect new transactions. Existing transaction snapshots retain plan version, duration, base/minimum, charged/paid amount, currency, actors and validity. An approved customer/plan agreement survives a plan base increase.

## Enrolment and operational lookup

POST `/staff/memberships/members` accepts propertyId, name and mobile. Returns member id/name. GET `/staff/memberships/members?propertyId=<uuid>&search=<text>&after=<uuid>` searches name substring or exact mobile; returns at most 50 id/name entries with nextAfterId. Contacts are not returned or logged in list projections.

GET `/staff/memberships/members/:id?propertyId=<uuid>` returns subscriptions, validity, active/expired status and applicable recurring price/agreement version. Applicable recurring price is an operational price quote exception, not unrestricted financial history. History remains readable after module disablement.

## Sales and renewals

POST `/staff/memberships/transactions`:

```json
{
  "propertyId": "replace-property-uuid",
  "memberId": "replace-member-uuid",
  "planId": "replace-plan-uuid",
  "reference": "MEMBERSHIP-unique-reference",
  "action": "sale",
  "expectedPlanVersion": 1,
  "amountMinor": 100000,
  "paidMinor": 100000,
  "currency": "INR"
}
```

Use action renewal for an existing member/plan subscription. paidMinor must equal amountMinor before activation. This records staff-supplied payment facts; no payment gateway verifies/transfers funds. Pending approval may record reported payment but does not grant new validity; rejecting it does not automatically issue a refund. Refund accounting/policy is separate scope.

An amount at/above the applicable minimum completes immediately. The minimum is current plan base unless an owner-approved recurring amount exists. Below that amount produces pending state. Responses give transaction state/subscription/validity, not unrestricted financial history. An active sale with an existing subscription must use renewal; expired subscriptions also renew rather than create a second entitlement.

Active renewals extend from current expiry; expired renewals restart on today's IST business date. Validity is start-inclusive/end-exclusive. Calendar month addition clamps to the last valid day (January 31 to February 28/29). Distinct renewals serialize; identical reference/body retries return the same original transaction and never extend twice. Changed request under the same property/organization reference returns 409. Completed replay remains available after module disablement.

## Owner approvals and recurring price changes

GET `/staff/memberships/approvals?propertyId=<uuid>` returns up to 100 pending requests with base/requested amount and customer/plan IDs, owner only. POST `/staff/memberships/transactions/:id/decision` accepts approve true/false. Rejection grants no new validity; repeated same decision is safe. Approval validates current module, plan version and recurring agreement version, then commits subscription/validity and immutable price snapshots once. Changed plan/agreement requires rejection and a fresh request, not silently repricing the old one.

Approved below-base amount becomes the recurring amount for this customer and same plan. Later renewals at that amount need no repeated approval, even after plan base increases. A further reduction creates another approval request.

PUT `/staff/memberships/subscriptions/:id/price` accepts propertyId, amountMinor and expectedAgreementVersion. Owner only; increments agreement version and audits the change. The new amount affects future renewals only. Previous completed prices/validity are unchanged; older pending approvals fail their agreement-version check. Zero is explicit; negative/unsafe minor amounts are rejected.

## Integrity and limitations

Organization locks serialize staff authorization changes and membership writes; the same transaction validates current session/property/role, writes receipt/entitlement and audits. Composite foreign keys protect plan/member/subscription ownership. Cross-property IDs, receptionist administrative writes, stale plans and incomplete payment fail atomically.

No sports booking benefit/usage quota, member resource discount, suspension/transfer, backdated/future-dated sale, automatic charging, payment gateway, refund automation, marketplace membership pricing or graphical UI is implemented. Current plans sell time-valid membership entitlements; they do not grant free inventory or bypass walk-in floors. Configure actual plan values before enabling real sales. Benefits must be explicitly implemented/tested against the shared booking allocation path before being advertised.

Lists of active plans and approval requests are currently capped at 100; customer lookup has keyset pagination. No unrestricted receptionist revenue/export endpoint is provided. Standard separate sandbox/production databases remain required; no external emails/notifications are sent by these APIs.

Run `npm run test:memberships` for real PostgreSQL membership cases and `npm run check`/`npm run test:local` for regression checks. Do not use production databases for tests.

Verified: full regression 107/107 and strict typecheck/11 units passed; migration 016 applied to development DB. Final focused suite also checks the added effective-settings read contract. Restart API to load memberships; no plans/members were created in the development DB automatically.


Coaching plan setup: user selected Kids Coaching, Beginner Coaching, Intermediate Coaching, Advanced Coaching, Competitive Training and Adult Coaching; all INR500 for exactly 30 days, editable later. No sport inferred or coach/batch/attendance/benefit entitlements added. Migration 025 adds nullable duration_days to plans and immutable transaction snapshots. NULL preserves calendar-month legacy plans/receipts; fixed days use exact date arithmetic. Active renewal extends expiry; expired renewal restarts today. Existing owner approval and recurring price rules remain unchanged. Admin UI chooses exact days or calendar months.

Local setup completed: all six coaching plans are active for the first property at INR500 / exactly 30 days; original unrelated plans preserved. Migration 025 applied; backend restarted. Builds/typechecks passed, membership PostgreSQL/API suite 6/6 and browser suite 15/15 passed, including exact-day renewal snapshots and admin day/price configuration. Read-after-write API verified all six names, durationDays=30 and baseMinor=50000.
