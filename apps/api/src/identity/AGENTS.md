# Identity and access

Read docs/engineering/STAFF_MANAGEMENT_HARNESS.md for remaining S1 scope and transaction/security gates. Staff assignment edits must recheck actor grants in the transaction and revoke target sessions atomically. Membership below-base approvals are owner-only exceptions planned separately in STAFF_MEMBERSHIP_HARNESS.md.

Own staff roles, assignments, authenticated tenant/property context and credential rotation. Authenticate before data lookup; authorize resource ownership on ID-only confirm/cancel/map routes too.

Separate permissions for applicable quotes, new price entry, direct walk-in confirmation, membership sale/renewal, finance.read and finance.edit. Receptionists get the first five, with server-enforced base minimum; operators do not. Managers cannot grant owner roles or access another property. Platform-support access excludes customer finance by default. Read docs/engineering/STAFF_MEMBERSHIP_HARNESS.md before staff implementation.

Provider keys have environment, integration and property scopes and safe verifier storage. Never log raw keys. Test invalid/revoked keys, overlapping rotation, cross-property IDs, role escalation and finance projections.

Only server-generated 256-bit random API secrets use the salted/domain-separated fast verifier. Preserve legacy scrypt upgrade after successful verification and per-request database revocation/expiry/scope checks. Never reuse fast API-key hashing for human passwords or cache raw secrets/authorization through revocation. Authentication admission is bounded independently of per-key provider quotas. See docs/engineering/SECURITY_LOAD_REPORT.md.
