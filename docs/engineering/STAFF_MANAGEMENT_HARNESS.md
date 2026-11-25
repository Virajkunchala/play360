# S1 staff management completion harness

Status: S1.1/S1.2 implemented; remaining steps are planned. Staff list/detail and versioned assignment PUT/DELETE are delivered with atomic session revocation/audit and transactional authority checks. See STAFF_AUTH_RUNBOOK.md for actual contracts. Password lifecycle, invitations/recovery and audit-view APIs remain pending.

Latest implementation: S1.3 password change, explicit self/owner session revocation, same-origin CSRF refresh and scoped access-audit API now exist. S1.4 invitation/recovery still pending. No UI is implied. Full four-section sequence is recorded in LOCAL_OPERATIONS_DELIVERY.md.

Latest S1.4 implementation: invitations/reset with purpose/environment-bound single-use expiring token verifiers, scoped authenticated issuance, authority recheck on redemption and private local token CLI. See STAFF_AUTH_RUNBOOK.md; external delivery remains unconfigured. Pricing/bookings/memberships and UI remain subsequent scope.

## Product and deployment context

Start with one property. Assigned receptionists operate across its configured resources; staff access is property-wide in this phase, not a separate permission per court. Facility creation, schedules and base-price configuration remain owner/manager administration. New courts and properties are data, never copied application code.

Different customers have separate organizations. Additional locations of the same customer belong to its organization. Initially share the application and production PostgreSQL database; retain organization/property scope in every relationship/query. Sandbox databases and credentials remain separate from production. This phase does not provision infrastructure or implement organization/property onboarding.

An owner covers their organization; a manager or receptionist has explicit property assignments. One account can be manager at one property and receptionist at another within its organization. Current staff_users is organization-bound with globally unique normalized email: cross-organization identities are not supported by this schema and must not be silently added.

## Existing implementation and gaps

Migration 010 contains staff_users, staff_assignments, staff_sessions, staff_login_attempts and staff_access_audit. Existing routes provide login/logout/current-user, direct staff provisioning and owner-controlled non-owner deactivation. Session authentication reloads active state and assignments from PostgreSQL. Adaptive password hashing, session expiry/environment checks, Origin/CSRF and login admission limits exist.

Missing: password change/reset, invitations, explicit session-management actions and accessible audit history. Staff list/detail and assignment/role mutation now exist. Backend remains without a staff UI. Do not recreate session authentication or use partner/operations keys for these browser routes.

## Authorization rules

| Action | Owner | Manager | Receptionist |
|---|---|---|---|
| List staff | Own organization | Relevant staff in managed properties | No |
| View assignments | All own-organization assignments | Managed-property projections only | Own assignments through current-user |
| Add/remove manager assignment | Own organization | No | No |
| Add/remove receptionist assignment | Own organization | Managed property, subject to target restrictions | No |
| Promote/demote manager | Own organization | No | No |
| Invite receptionist | Own properties | Managed properties | No |
| Invite manager | Own properties | No | No |
| Deactivate account globally | Existing owner-only policy | No | No |
| Change own password/revoke own sessions | Yes | Yes | Yes |
| Issue another user's reset/revoke sessions | Own non-owner staff | No | No |
| Read access audit | Organization scope | Managed-property events only | No |

Managers cannot modify owner accounts, their own assignments or a manager assignment. A user with manager access elsewhere cannot be used to escalate privileges: manager actions only add/remove a receptionist assignment at their own managed property, and never modify the target's other assignments. Owners cannot use these routes to create/promote additional owners. Owner lifecycle/ownership transfer stays outside this slice.

## Proposed API contracts

Use strict DTOs, existing staff session guard and explicit response projections. UUIDs supplied by clients select records only; organization comes from authentication. Use 400 invalid DTO, 401 unauthenticated, 403 denied capability, 404 hidden/unknown target and 409 conflicting lifecycle/version. Lists use a maximum 100 rows and stable keyset cursors.

| Proposed route | Contract |
|---|---|
| GET /staff/users | Optional property filter, limit/cursor; id, permitted email, active, owner flag and visible assignments only |
| GET /staff/users/:id | Same authorization/projection as list, no additional hidden assignments |
| PUT /staff/users/:id/assignments/:propertyId | role manager/receptionist, expected access version; validate target/property ownership and actor grants |
| DELETE /staff/users/:id/assignments/:propertyId | Expected access version; removes only that property assignment |
| POST /staff/auth/password/change | Current password and new password; atomically update verifier and revoke all sessions |
| POST /staff/auth/sessions/revoke | Revoke all own sessions, including current session |
| POST /staff/users/:id/sessions/revoke | Owner-only revocation for non-owner staff |
| POST /staff/invitations | Email, propertyId, permitted role; create pending invitation rather than active access |
| POST /staff/invitations/accept | Single-use token and password; no existing session required; exact Origin and abuse bounds |
| POST /staff/users/:id/password-reset | Owner creates bounded recovery credential for non-owner staff |
| POST /staff/auth/password/reset | Single-use recovery token/new password; atomic verifier update, token consumption and session revocation |
| GET /staff/access-audit | Safe paginated actor/target/action/property/time; projected old/new roles where allowed |

These names are proposed until implementation. Extend StaffGuard to enforce Origin/CSRF for PUT/DELETE as it already does POST. Do not bypass checks in a new controller. Provide a browser-safe CSRF refresh strategy for page reloads: rotate/return a token through an authenticated same-origin endpoint, with explicit session linkage and tests.

Do not expose public reset issuance that leaks whether an email exists. Public self-service email recovery requires a separately configured delivery channel. Initially reset issuance is authenticated owner administration; possession of a recovery token is required for redemption.

## Invitation and recovery safety

Use random high-entropy tokens, hash-only persistence, purpose/environment/user-or-invitation binding, expiry and atomic single-use consumption. Proposed technical defaults: invitations expire after 48 hours; password recovery after 30 minutes. Reissuing invalidates previous tokens. Never return reset tokens in staff lists, audits, logs or normal API error payloads.

For local verification, use a trusted CLI that writes raw issued tokens to an exclusive private .local file. Administrative API issuance returns safe pending metadata; durable delivery reference allows a later authorized delivery mechanism. No automatic email/SMS messages in this phase. Document how the administrator obtains a token in local mode before claiming the invitation flow usable.

On invitation acceptance recheck issuer authority and target property/organization before granting access. Removed issuer permissions, revoked invitations, deactivated targets and changed assignments cannot resurrect access. An existing same-organization user requires authentication or an explicit verified linking flow; do not overwrite their password using an invitation. Cross-organization email collisions must fail generically without revealing the other customer.

## Transaction and race rules

Lock relevant staff authorization rows in deterministic order. Recheck actor authority inside the mutation transaction; authentication before a transaction is insufficient if privileges are concurrently removed. Assignment change, version increment, session invalidation and audit commit together. Compare expected version to avoid lost edits.

Conservatively revoke all target staff sessions on assignment/role changes. Losing one property must not leave an old session with stale grants. Historical bookings, memberships and actor references survive assignment removal/deactivation. A user with no assignments has no property operations; do not infer access from organization membership alone.

Password change must verify current credentials under concurrency-safe version checks; a concurrent reset cannot be overwritten using the old password. Invitation/reset redemption uses row locking or conditional updates so exactly one caller consumes a token. Password/session/token changes roll back together on failure. Never activate an account implicitly during password reset.

## Schema and module plan

Review migration 010 before adding the next numbered migration. Add staff access/password version fields as needed; expand audit with constrained action and safe role-change metadata. Add dedicated invitation/recovery tables with tenant/property composite ownership, purpose, issuer, intended grant, token verifier, expiry, consumed/revoked state and environment. Do not store plaintext passwords/tokens or arbitrary customer payloads.

Identity owns authorization/services; contracts owns strict schemas/projections; database owns migrations/transactions; tests owns real API/database checks. Keep controllers thin. Split growing staff services by lifecycle responsibility rather than adding provider-specific branches. Existing password utility and shared transaction helper remain reusable.

## Development order and exit gates

| Step | Reviewable deliverable | Required evidence |
|---|---|---|
| S1.1 | Staff list/detail and safe projections | Two organizations plus two properties in one organization; managers cannot see other assignments |
| S1.2 | Versioned assignment add/change/remove and audited session revocation | Owner grants; manager restrictions; stale versions; concurrent access removal; atomic rollback |
| S1.3 | Password change and session-management routes; CSRF reload support | Wrong password denied, all sessions revoked, expired/environment sessions denied, browser write protections |
| S1.4 | Invitations and recovery persistence, issuance/local token CLI and atomic redemption | Expired/revoked/replayed tokens, issuer revocation, existing-account safety and concurrent redemption |
| S1.5 | Audit views, regression and runbook updates | Tenant/property-safe audit, no secrets/finance leaks, all existing partner/worker tests continue passing |

Build S1.1 and S1.2 first, followed by password lifecycle and invitations. No UI work or membership approvals are implied by these backend steps. Once S1 exits, proceed to S2 configured pricing, S3 staff walk-ins, S4 memberships with owner-approved recurring discounts, S5 React console and S6 release verification.

## Verification and completion checklist

- Use existing npm run check and npm run test:staff; expand the real-PostgreSQL suite. Run npm run test:local after changes to shared authorization/schema.
- Test organization isolation, assignment projection, manager role escalation, foreign ID-only targets, self-escalation and missing module-independent permissions.
- Test immediate session denial after assignment/deactivation/password/reset changes; race privilege removal against an in-flight administrative mutation.
- Test audit/assignment/session atomicity on induced failure, conflict versions, token reuse and concurrent token redemption.
- Test invalid bodies, pagination limits, exact-Origin/CSRF on every write verb, throttling and sanitized error responses.
- Confirm migrations preserve populated user/booking fixtures; never reset the development database.
- Document exact usable local commands only after implementing them. Runbook must distinguish implemented APIs, local token handling, pending external delivery and missing UI.
- S1 is complete only when these lifecycle/API tests pass and documented local administration works. Public production still requires deployed security checks, HTTPS, proxy abuse controls and separately authorized infrastructure setup.
