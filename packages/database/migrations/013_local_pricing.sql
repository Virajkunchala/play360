CREATE TABLE local_rate_versions (
 organization_id uuid NOT NULL, property_id uuid NOT NULL, resource_id varchar(64) NOT NULL,
 version integer NOT NULL CHECK(version>0), amount_minor bigint NOT NULL CHECK(amount_minor BETWEEN 0 AND 9007199254740991),
 currency text NOT NULL CHECK(currency='INR'), actor_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,property_id,resource_id,version),
 FOREIGN KEY(organization_id,property_id,resource_id) REFERENCES resources(organization_id,property_id,id),
 FOREIGN KEY(organization_id,actor_id) REFERENCES staff_users(organization_id,id)
);
CREATE TABLE local_pricing_quotes (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL, property_id uuid NOT NULL,
 creator_id uuid NOT NULL, config_version integer NOT NULL, currency text NOT NULL CHECK(currency='INR'),
 total_minor bigint NOT NULL CHECK(total_minor BETWEEN 0 AND 9007199254740991),
 entries jsonb NOT NULL CHECK(jsonb_typeof(entries)='array'),
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
 FOREIGN KEY(organization_id,property_id,config_version) REFERENCES property_configuration_versions(organization_id,property_id,version),
 FOREIGN KEY(organization_id,creator_id) REFERENCES staff_users(organization_id,id)
);
