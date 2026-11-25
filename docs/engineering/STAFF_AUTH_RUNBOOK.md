# Staff authentication: first implementation slice

Apply migrations with PostgreSQL running: `npm run db:migrate`. Bootstrap an owner through the trusted local command:

```text
npm run staff:bootstrap -- <organization-uuid> <owner-email> .local/owner-login.json
```

The command generates a random password, saves it privately and never prints it. Do not commit the file. Restart the API. This slice has no graphical login page.

POST `/staff/auth/login` accepts email/password and requires an exact Origin matching `STAFF_ORIGIN` (default http://127.0.0.1:3000 only for local). It sets an eight-hour HttpOnly SameSite=Strict cookie and returns a CSRF token. Nonlocal environments require explicit STAFF_ORIGIN and HTTPS; cookies are Secure. No cross-origin CORS support is enabled; serve the eventual UI and staff API through one origin.

GET `/staff/auth/me` returns current organization/property roles without secrets. POST `/staff/auth/logout` revokes the session. All authenticated POST routes require the cookie, matching Origin and X-CSRF-Token from login.

POST `/staff/users` accepts email, password (12–128 characters), propertyId and role manager/receptionist. Owners create staff for their properties; managers create receptionists only in assigned properties. Passwords must be provisioned securely; this is a direct provisioning API, not invitation delivery. POST `/staff/users/:id/deactivate` is owner-only and cannot deactivate an owner; sessions are revoked immediately.

Password hashing uses adaptive scrypt, separate from partner key hashing. Authentication checks active users, current property assignments, session expiry/revocation and environment on every request. Login has a four-request in-flight cap and ten attempts per normalized email per fifteen minutes. Add proxy-level network abuse limits for public deployment.

Run `npm run test:staff` for isolated real-PostgreSQL security checks. No configured rates, manual booking or membership endpoints are delivered. Invitation/reset flows, password changes, session-management routes and broader owner lifecycle remain pending S1 work; do not call the full staff-management phase complete. Membership owner-approval exceptions are recorded in STAFF_MEMBERSHIP_HARNESS.md for S4.

## Staff listing and assignments (migration 011)

## Password, session and audit APIs

POST `/staff/auth/password/change` accepts currentPassword and newPassword (12–128 characters). It verifies the current password within the locked transaction, updates the verifier, revokes all user sessions and audits the change. Login again after success. POST `/staff/auth/sessions/revoke` revokes all your sessions; POST `/staff/users/:id/sessions/revoke` lets an owner revoke a non-owner staff member's sessions in the same organization.

GET `/staff/auth/csrf` requires the session cookie and exact configured Origin and returns a fresh csrfToken for page reloads; the old token becomes invalid. Use X-CSRF-Token on subsequent writes. GET `/staff/access-audit` accepts after (numeric event ID, default 0) and limit (1–100). Owners see organization events; managers see only managed-property events; receptionists are denied. Responses contain safe actor/target/action/time/role metadata, no passwords or tokens.

These routes are implemented without a new migration. Invitations and token-based password reset remain pending. No notifications are sent automatically.

## Invitations and password recovery (migration 012)

POST `/staff/invitations` accepts email, propertyId and manager/receptionist role. Owners invite within their organization; managers invite receptionists only at managed properties. Existing account emails are rejected rather than overwriting passwords. Response contains id, purpose and pending_delivery status, never a raw token.

POST `/staff/users/:id/password-reset` is owner-only for active non-owner users in the same organization. Invitation lifetime is 48 hours; reset lifetime 30 minutes. Reissuance invalidates prior unconsumed requests for that email/target and purpose/environment.

Local delivery uses `npm run staff:token -- <request-id> .local/staff-token.json`. This trusted CLI refuses nonlocal environments, writes a raw token privately and invalidates a previous token for that request. It cannot extend an expired/revoked/consumed request. Transfer the token through a secure local testing process; do not log or commit the file.

POST `/staff/invitations/accept` or `/staff/auth/password/reset` accepts token and password with the configured exact Origin. These routes require possession of the single-use token, not an existing session/CSRF token. Redemption rechecks issuer authority and environment; revoked/expired/deactivated targets cannot restore access. Acceptance creates the staff account/assignment atomically; reset updates password and revokes all sessions. Login after success.

External email/SMS delivery and production token distribution are not configured. This is a functional local lifecycle, not a deployed invitation-delivery service. No automatic messages are sent. Password-reset recovery for owner accounts/ownership transfer remains separate scope.

Verification: all 94 real-PostgreSQL/API regression tests, 10 units and strict typecheck passed. Tests cover concurrent token redemption, purpose mismatch, expiry/revocation, issuer deactivation and reset-driven session revocation. Local token CLI is compiled; raw output files must remain private.

Verification for this slice: strict typecheck, 10 units and all 92 real-PostgreSQL/API tests passed, including password change, multiple-session revocation, CSRF refresh and safe audit/owner-revocation checks. Restart the API to load new routes.

GET `/staff/users` accepts optional `propertyId`, `after` UUID cursor and `limit` (1–100). It returns users and nextCursor. GET `/staff/users/:id` returns one safe staff projection. Owners see their organization; managers see relevant users and assignments only in properties they manage. Receptionists cannot list staff. Responses include id, email, active, owner, accessVersion and visible assignments, never password/session verifiers.

PUT `/staff/users/:id/assignments/:propertyId` accepts `{ "role": "receptionist", "expectedAccessVersion": 1 }`. Role may be manager or receptionist; DELETE the same path accepts `{ "expectedAccessVersion": 1 }`. Get the current accessVersion from staff detail first. Both require Origin and X-CSRF-Token plus the session cookie. The server increments accessVersion, revokes all target sessions and writes an audit atomically. Stale versions return 409; refresh before a further edit. A successful repeated same-role PUT still increments/revokes.

Managers can add/remove receptionist assignments at managed properties, but cannot change manager assignments, owner accounts, themselves or other property grants. Owners manage non-owner staff within their organization. Removing the last assignment preserves account/history but grants no property access. Deactivated accounts cannot receive assignment changes. Creation/deactivation now also recheck actor authority inside serialized organization administration transactions.

Restart the API after applying migration 011. New property setup is still configuration/onboarding work, not part of staff-assignment endpoints. There is no staff UI or invitation delivery yet.

Latest verification: strict typecheck and 10 units passed; all 90 real-PostgreSQL/API regression tests passed, including 7 staff cases covering assignment projection, concurrent version edits, revocation, rollback and stale authenticated actor rejection. Migration 011 applied successfully to the development database.

Verified: typecheck and 10 units; full regression 87/87; expanded focused staff suite 5/5 including expiry/environment denial. Migration 010 applied to the configured development database. No owner was bootstrapped automatically. Production requires HTTPS, configured origin and deployment security review.


Owner booking diagnostics: local owner BT01 quote succeeds and offline bookings are enabled. Opening another tab rotates session CSRF, making an older tab fail before domain execution. Staff guard now reports CSRF_INVALID separately from STAFF_ORIGIN_MISMATCH and genuine role/property denial. UI refreshes CSRF through the same-origin authenticated endpoint and retries the exact original body once only after explicit CSRF_INVALID; concurrent refreshes share a promise. No automatic retry for origin/permission errors, timeouts or server failures. No weakening of authentication, CSRF or live scope checks; no database migration.

Verification: backend/UI builds and strict typechecks passed; all 13 staff API/PostgreSQL checks and all 14 browser checks passed. Multi-tab regression confirms one CSRF rejection followed by successful owner quote recovery; wrong origin and genuine authorization checks remain enforced.
