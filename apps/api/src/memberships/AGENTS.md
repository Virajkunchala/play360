# Customer membership implementation boundary

Core membership backend is implemented. Read docs/engineering/MEMBERSHIP_RUNBOOK.md for settings override, scoped plans, sales/renewals, owner approvals and recurring agreements. Keep booking benefits/quotas/suspension/refund automation disabled until implemented. Current entitlements do not grant inventory or alter walk-in/partner pricing.

Latest exception overrides the blanket floor below: below-base membership sale/renewal needs owner approval before completion; approved amount recurs on monthly renewals for the same customer/plan. Further reduction needs fresh approval. Persist pending/approved/rejected state and approval snapshots atomically; retries cannot duplicate approval or extend entitlement twice. Walk-in floors are unchanged.

Core sale/enrolment, renewals and approvals are implemented and tested. Default disabled until property settings/plan values are explicitly configured. Separate customer members/entitlements from staff authorization. Read docs/engineering/STAFF_MEMBERSHIP_HARNESS.md and MEMBERSHIP_RUNBOOK.md; benefits/quotas remain unimplemented.

Owner/admin defines plan base prices; receptionists sell/renew at or above those minimums. Active renewal extends expiry; expired renewal begins on renewal date in property timezone. Serialize subscription updates and persist idempotent receipts, pricing/validity snapshots and audit atomically. Actual duration/benefits, suspension and payment policies require explicit inputs. Use property-scoped inventory for supported booking benefits; never apply them to marketplace prices without contract support. Cross-property benefits remain separate scope.
