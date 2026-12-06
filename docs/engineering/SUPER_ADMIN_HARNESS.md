# Organization super-admin user management

The **Users** screen supports an explicitly granted super admin. The grant is scoped to the deployment environment. All user operations use the signed-in account's organization.

## Purpose and boundaries

An organization super admin can manage staff in the same organization. The separate `DEVELOPER_USER_IDS` allowlist grants access to host monitoring. A developer who needs owner functions, super-admin user management and monitoring must receive the corresponding permissions explicitly.

## Initial workflow

- List up to 100 users in the organization with email, owner flag and active status.
- Create owners, property managers and receptionists directly. Manager and receptionist accounts use the selected property. Share the temporary password privately.
- Reset another account's password, activate it or deactivate it. These actions revoke existing sessions and record the actor, target, organization, action and time.
- Protect the current account, accounts with a live super-admin grant and the last active owner from accidental deactivation. Existing role-assignment editing remains available in the owner staff screen.

## Deployment

Apply migration 031 to create the grant and audit tables. Deployment itself grants no accounts additional permissions. The scripts in this repository for demo developer and super-admin accounts are local-only. Use explicitly authorized provisioning for nonlocal accounts.
