CREATE TABLE resource_schedule_changes (
 id bigserial PRIMARY KEY,
 organization_id uuid NOT NULL, property_id uuid NOT NULL,
 configuration_version integer NOT NULL, actor_id uuid NOT NULL,
 before_values jsonb NOT NULL, after_values jsonb NOT NULL,
 partner_acknowledged boolean NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(organization_id,property_id,configuration_version) REFERENCES property_configuration_versions(organization_id,property_id,version),
 FOREIGN KEY(organization_id,actor_id) REFERENCES staff_users(organization_id,id)
);
