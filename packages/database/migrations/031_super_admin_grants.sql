-- An explicit environment-specific platform grant; developer monitoring is separate.
CREATE TABLE platform_super_admin_grants (
 user_id uuid NOT NULL REFERENCES staff_users(id),
 environment text NOT NULL CHECK (environment IN ('local','sandbox','production')),
 granted_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz,
 PRIMARY KEY (user_id, environment),
 CHECK (revoked_at IS NULL OR revoked_at >= granted_at)
);

CREATE TABLE platform_super_admin_audit (
 id bigserial PRIMARY KEY,
 environment text NOT NULL CHECK (environment IN ('local','sandbox','production')),
 actor_id uuid NOT NULL REFERENCES staff_users(id),
 target_organization_id uuid NOT NULL REFERENCES organizations(id),
 target_user_id uuid NOT NULL REFERENCES staff_users(id),
 action text NOT NULL CHECK (action IN ('user.created','user.password_reset','user.activated','user.deactivated','user.assignment_changed')),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (target_organization_id,target_user_id) REFERENCES staff_users(organization_id,id)
);
