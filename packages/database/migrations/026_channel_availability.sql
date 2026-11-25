CREATE TABLE channel_policy_versions (
 organization_id uuid NOT NULL,property_id uuid NOT NULL,environment text NOT NULL CHECK(environment IN ('local','sandbox','production')),
 channel_key text NOT NULL,provider text NOT NULL CHECK(provider IN ('playo','khelomore','district')),integration_id uuid,
 version integer NOT NULL CHECK(version>0),rules jsonb NOT NULL CHECK(jsonb_typeof(rules)='array' AND jsonb_array_length(rules)<=100),
 reason varchar(500) NOT NULL CHECK(length(reason)>0),actor_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,property_id,environment,channel_key,version),
 FOREIGN KEY(organization_id,property_id) REFERENCES properties(organization_id,id),
 FOREIGN KEY(organization_id,integration_id,property_id) REFERENCES integration_properties(organization_id,integration_id,property_id),
 FOREIGN KEY(organization_id,actor_id) REFERENCES staff_users(organization_id,id),
 CHECK((provider='district' AND channel_key='district-manual' AND integration_id IS NULL) OR (provider IN ('playo','khelomore') AND integration_id IS NOT NULL AND channel_key=integration_id::text))
);
CREATE TABLE channel_policy_heads (
 organization_id uuid NOT NULL,property_id uuid NOT NULL,environment text NOT NULL,channel_key text NOT NULL,version integer NOT NULL,
 PRIMARY KEY(organization_id,property_id,environment,channel_key),
 FOREIGN KEY(organization_id,property_id,environment,channel_key,version) REFERENCES channel_policy_versions(organization_id,property_id,environment,channel_key,version)
);
CREATE TABLE district_channel_acknowledgements (
 organization_id uuid NOT NULL,property_id uuid NOT NULL,environment text NOT NULL,channel_key text NOT NULL CHECK(channel_key='district-manual'),version integer NOT NULL,
 actor_id uuid NOT NULL,note varchar(500) NOT NULL CHECK(length(note)>0),created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,property_id,environment,channel_key,version),
 FOREIGN KEY(organization_id,property_id,environment,channel_key,version) REFERENCES channel_policy_versions(organization_id,property_id,environment,channel_key,version),
 FOREIGN KEY(organization_id,actor_id) REFERENCES staff_users(organization_id,id)
);

ALTER TABLE inventory_operations ADD COLUMN sales_policy_versions jsonb NOT NULL DEFAULT '{}'::jsonb;
