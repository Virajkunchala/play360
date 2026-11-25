CREATE TABLE staff_recovery_tokens (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations(id),
 issuer_id uuid NOT NULL, target_id uuid, email text,
 property_id uuid, role text CHECK(role IN ('manager','receptionist')),
 purpose text NOT NULL CHECK(purpose IN ('invite','reset')), environment text NOT NULL,
 token_hash text UNIQUE, expires_at timestamptz NOT NULL,
 consumed_at timestamptz, revoked_at timestamptz,
 FOREIGN KEY(organization_id,issuer_id) REFERENCES staff_users(organization_id,id),
 FOREIGN KEY(organization_id,target_id) REFERENCES staff_users(organization_id,id),
 FOREIGN KEY(organization_id,property_id) REFERENCES properties(organization_id,id),
 CHECK((purpose='invite' AND email IS NOT NULL AND property_id IS NOT NULL AND role IS NOT NULL AND target_id IS NULL)
 OR (purpose='reset' AND target_id IS NOT NULL AND email IS NULL AND property_id IS NULL AND role IS NULL))
);
