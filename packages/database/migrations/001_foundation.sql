CREATE TABLE organizations (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (length(name) > 0)
);
CREATE TABLE properties (
  id uuid PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES organizations(id),
  name text NOT NULL CHECK (length(name) > 0),
  timezone text NOT NULL,
  currency char(3) NOT NULL,
  inventory_mode text NOT NULL DEFAULT 'managed' CHECK (inventory_mode IN ('managed','external')),
  UNIQUE (organization_id,id)
);
CREATE TABLE property_configuration_versions (
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  state text NOT NULL CHECK (state IN ('draft','validated','active','superseded')),
  config jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by text NOT NULL,
  PRIMARY KEY (organization_id,property_id,version),
  FOREIGN KEY (organization_id,property_id) REFERENCES properties(organization_id,id)
);
CREATE UNIQUE INDEX property_one_active_configuration
  ON property_configuration_versions(organization_id,property_id) WHERE state='active';
CREATE TABLE resources (
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  id varchar(64) NOT NULL,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (organization_id,property_id,id),
  FOREIGN KEY (organization_id,property_id) REFERENCES properties(organization_id,id)
);
CREATE TABLE resource_sports (
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  resource_id varchar(64) NOT NULL,
  sport text NOT NULL CHECK (sport ~ '^[a-z_]+$'),
  PRIMARY KEY (organization_id,property_id,resource_id,sport),
  FOREIGN KEY (organization_id,property_id,resource_id) REFERENCES resources(organization_id,property_id,id)
);
CREATE TABLE resource_schedules (
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  resource_id varchar(64) NOT NULL,
  configuration_version integer NOT NULL,
  slot_minutes integer NOT NULL CHECK (slot_minutes BETWEEN 1 AND 1440),
  opening_time time NOT NULL,
  closing_time time NOT NULL,
  rate_minor bigint NOT NULL CHECK (rate_minor >= 0),
  PRIMARY KEY (organization_id,property_id,resource_id,configuration_version),
  FOREIGN KEY (organization_id,property_id,resource_id) REFERENCES resources(organization_id,property_id,id),
  FOREIGN KEY (organization_id,property_id,configuration_version)
    REFERENCES property_configuration_versions(organization_id,property_id,version)
);
CREATE TABLE partner_integrations (
  id uuid PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES organizations(id),
  provider text NOT NULL CHECK (provider IN ('playo','khelomore')),
  environment text NOT NULL CHECK (environment IN ('local','sandbox','production')),
  enabled boolean NOT NULL DEFAULT false,
  flow text NOT NULL CHECK (flow IN ('order','direct')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (provider <> 'khelomore' OR flow = 'direct'),
  UNIQUE (organization_id,id)
);
CREATE TABLE integration_properties (
  organization_id uuid NOT NULL,
  integration_id uuid NOT NULL,
  property_id uuid NOT NULL,
  PRIMARY KEY (organization_id,integration_id,property_id),
  FOREIGN KEY (organization_id,integration_id) REFERENCES partner_integrations(organization_id,id),
  FOREIGN KEY (organization_id,property_id) REFERENCES properties(organization_id,id)
);
CREATE TABLE partner_resource_mappings (
  organization_id uuid NOT NULL,
  integration_id uuid NOT NULL,
  property_id uuid NOT NULL,
  external_venue_id varchar(64) NOT NULL,
  external_resource_id varchar(64) NOT NULL,
  resource_id varchar(64) NOT NULL,
  PRIMARY KEY (organization_id,integration_id,external_venue_id,external_resource_id),
  FOREIGN KEY (organization_id,integration_id,property_id)
    REFERENCES integration_properties(organization_id,integration_id,property_id),
  FOREIGN KEY (organization_id,property_id,resource_id) REFERENCES resources(organization_id,property_id,id)
);
CREATE TABLE partner_credentials (
  id uuid PRIMARY KEY,
  organization_id uuid NOT NULL,
  integration_id uuid NOT NULL,
  key_selector varchar(32) NOT NULL UNIQUE,
  verifier text NOT NULL,
  salt text NOT NULL,
  label text NOT NULL,
  permissions text[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  FOREIGN KEY (organization_id,integration_id) REFERENCES partner_integrations(organization_id,id)
);
CREATE TABLE credential_properties (
  credential_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  integration_id uuid NOT NULL,
  property_id uuid NOT NULL,
  PRIMARY KEY (credential_id,property_id),
  FOREIGN KEY (organization_id,integration_id,property_id)
    REFERENCES integration_properties(organization_id,integration_id,property_id)
);
ALTER TABLE partner_credentials ADD UNIQUE (id,organization_id,integration_id);
ALTER TABLE credential_properties ADD FOREIGN KEY (credential_id,organization_id,integration_id)
  REFERENCES partner_credentials(id,organization_id,integration_id);
CREATE INDEX integration_scope_lookup ON integration_properties(property_id,integration_id);
CREATE INDEX credential_scope_lookup ON credential_properties(credential_id);

