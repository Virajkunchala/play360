CREATE TABLE staff_users (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations(id),
 email text NOT NULL UNIQUE CHECK(email=lower(email)), password_hash text NOT NULL,
 active boolean NOT NULL DEFAULT true, owner boolean NOT NULL DEFAULT false,
 UNIQUE(organization_id,id)
);
CREATE TABLE staff_assignments (
 organization_id uuid NOT NULL, user_id uuid NOT NULL, property_id uuid NOT NULL,
 role text NOT NULL CHECK(role IN ('manager','receptionist')),
 PRIMARY KEY(user_id,property_id),
 FOREIGN KEY(organization_id,user_id) REFERENCES staff_users(organization_id,id),
 FOREIGN KEY(organization_id,property_id) REFERENCES properties(organization_id,id)
);
CREATE TABLE staff_sessions (
 token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES staff_users(id),
 csrf_hash text NOT NULL, environment text NOT NULL,
 expires_at timestamptz NOT NULL, revoked_at timestamptz
);
CREATE INDEX staff_session_user ON staff_sessions(user_id);
CREATE TABLE staff_login_attempts (
 identity_hash text PRIMARY KEY, attempts integer NOT NULL, window_start timestamptz NOT NULL
);
CREATE TABLE staff_access_audit (
 id bigserial PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations(id),
 actor_id uuid NOT NULL REFERENCES staff_users(id), target_id uuid NOT NULL REFERENCES staff_users(id),
 action text NOT NULL, property_id uuid, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(organization_id,property_id) REFERENCES properties(organization_id,id)
);
