CREATE TABLE inventory_cells (
  id bigserial PRIMARY KEY,
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  resource_id varchar(64) NOT NULL,
  business_date date NOT NULL,
  start_minute integer NOT NULL CHECK (start_minute >= 0 AND start_minute < 1440),
  end_minute integer NOT NULL CHECK (end_minute > start_minute AND end_minute <= 1440),
  configuration_version integer NOT NULL,
  price_minor bigint NOT NULL CHECK (price_minor >= 0),
  UNIQUE (organization_id,property_id,resource_id,business_date,start_minute),
  UNIQUE (organization_id,property_id,id),
  FOREIGN KEY (organization_id,property_id,resource_id) REFERENCES resources(organization_id,property_id,id),
  FOREIGN KEY (organization_id,property_id,configuration_version) REFERENCES property_configuration_versions(organization_id,property_id,version)
);
CREATE TABLE inventory_operations (
  id uuid PRIMARY KEY,
  public_id varchar(36) NOT NULL UNIQUE,
  organization_id uuid NOT NULL,
  integration_id uuid NOT NULL,
  external_reference varchar(64) NOT NULL,
  kind text NOT NULL CHECK (kind IN ('booking','hold','block')),
  state text NOT NULL CHECK (state IN ('held','confirmed','cancelled','expired','blocked','released')),
  request_hash text NOT NULL,
  slots jsonb NOT NULL,
  payment jsonb,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id,integration_id,external_reference),
  UNIQUE (organization_id,id),
  FOREIGN KEY (organization_id,integration_id) REFERENCES partner_integrations(organization_id,id)
);
CREATE TABLE inventory_allocations (
  id bigserial PRIMARY KEY,
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  cell_id bigint NOT NULL,
  operation_id uuid NOT NULL,
  active boolean NOT NULL DEFAULT true,
  released_at timestamptz,
  FOREIGN KEY (organization_id,property_id,cell_id) REFERENCES inventory_cells(organization_id,property_id,id),
  FOREIGN KEY (organization_id,operation_id) REFERENCES inventory_operations(organization_id,id)
);
CREATE UNIQUE INDEX one_active_cell_allocation ON inventory_allocations(cell_id) WHERE active;
CREATE INDEX allocation_operation ON inventory_allocations(operation_id) WHERE active;
CREATE INDEX expired_inventory_holds ON inventory_operations(expires_at) WHERE state='held';
CREATE TABLE inventory_day_closures (
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  resource_id varchar(64) NOT NULL,
  business_date date NOT NULL,
  reason text NOT NULL,
  PRIMARY KEY (organization_id,property_id,resource_id,business_date),
  FOREIGN KEY (organization_id,property_id,resource_id) REFERENCES resources(organization_id,property_id,id)
);
CREATE TABLE inventory_events (
  id bigserial PRIMARY KEY,
  organization_id uuid NOT NULL,
  operation_id uuid NOT NULL,
  event_type text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz,
  FOREIGN KEY (organization_id,operation_id) REFERENCES inventory_operations(organization_id,id)
);
