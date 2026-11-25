# District manual bookings

Confirmed: District collects customer payment; notifications arrive via District app or email. There is no API connection or automatic calendar/refund synchronization.

Plan: (1) migration and shared-engine manual creation/identity; (2) staff form/calendar source; (3) owner/manager cancellation and versioned reconciliation; (4) separate reporting/CSV; (5) real PostgreSQL and browser verification.

Rules:
- Organization/property/environment come from staff access. Owner, scoped manager and receptionist create; owner/manager alone cancel and reconcile. Existing offlineBookings module gates new manual entries; cleanup/history survive disablement.
- District is a manual source, not a registered API provider. No fabricated partner integration, service key or notification ingestion. Staff explicitly enters notification channel and reference, customer and all slot ranges.
- District payment is manually reported prepaid INR, distinct from walk-in floor and actual venue collection. Never recollect or infer settlement/refund. Reports show District collections separately.
- Unique identity is organization/property/environment/source/reference. Identical reordered ranges replay original booking; conflicting payload fails. Preserve original payment/customer facts and terminal state; a cancelled reference cannot resurrect inventory.
- Every slot allocates atomically via shared physical-cell engine, primary reads, deterministic locks and DB uniqueness. Conflicts roll back all entries/metadata/events. Staff must resolve conflicts in District; never overwrite another booking.
- Cancel requires a reason; first cancellation reason/actor/time are retained with allocation release. Reconciliation states needs_review/checked/unresolved, expected version and notes; checks mean staff comparison, not remote verification. Audit each mutation.
- Receptionists see operational reference/status/ranges/notification source, not unrestricted historical amounts/customer contacts or reconciliation notes. New-entry amount is allowed; lists project finance only for owner/manager.
- Bound lists with cursor/limit; no contacts, keys or financial payloads in logs. Do not ingest arbitrary email attachments or create CSV import in this slice.
- UI preserves original reference/body after ambiguous network failure. Explicit rejection permits correction; cancelled/conflicting references need manual resolution. No automatic retry under a new reference.
- Tests: role/tenant/environment scope, same-ref concurrency, competing channels, batch rollback, durable replay, cancelled replay, missing/zero/invalid input, disablement cleanup, reconciliation stale versions, audit rollback, reports and browser entry/cancel/reconcile.

Deployment: apply next migration without resetting data. Local backend is not proof of District synchronization; double booking remains possible before staff enters/updates both calendars. Dedicated District inventory/reservations are later scope.


Latest District entry decision: remove the payment-amount input from the staff UI. Migration 024 permits unknown reported amounts (SQL NULL), never fabricated zero. API accepts omitted/null reportedMinor; previously recorded numeric amounts and their retry hashes remain unchanged. Owner register labels unknown amounts as not recorded; reports sum known amounts only and count District bookings lacking amounts. Booking allocation, customer/reference checks, cancellation and reconciliation are unchanged.


## Planned channel availability (manual reopen) ? 25 October 2026

Requirements/design only; no policy implementation or production activation. Read [CHANNEL_AVAILABILITY_REQUIREMENTS.md](CHANNEL_AVAILABILITY_REQUIREMENTS.md), [CHANNEL_AVAILABILITY_HARNESS.md](CHANNEL_AVAILABILITY_HARNESS.md) and [implementation plan](CHANNEL_AVAILABILITY_IMPLEMENTATION_PLAN.md). User confirmed configurable Playo/KheloMore new-sales closure and manual date/time-specific reopening, District manual checklist, walk-ins unchanged, and honouring existing valid holds until original expiry. Keep physical inventory/blocks separate, preserve receipts/cleanup/finance and existing pricing/hours/mappings. KheloMore commercial-closure status/ownership and post-cancel behavior plus Playo error/freshness semantics require explicit partner UAT; do not claim the supplied contracts already define them.
