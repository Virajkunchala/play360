ALTER TABLE partner_integrations ADD COLUMN settings jsonb NOT NULL DEFAULT '{}';
ALTER TABLE inventory_operations ADD COLUMN provider_metadata jsonb;
CREATE TABLE partner_sport_mappings (
  organization_id uuid NOT NULL,
  integration_id uuid NOT NULL,
  external_venue_id varchar(64) NOT NULL,
  external_sport_id varchar(64) NOT NULL,
  sport text NOT NULL,
  PRIMARY KEY (organization_id,integration_id,external_venue_id,external_sport_id),
  FOREIGN KEY (organization_id,integration_id,external_venue_id) REFERENCES partner_venue_mappings(organization_id,integration_id,external_venue_id)
);
INSERT INTO partner_sport_mappings
  SELECT DISTINCT m.organization_id,m.integration_id,m.external_venue_id,rs.sport,rs.sport
  FROM partner_resource_mappings m JOIN partner_integrations i ON i.id=m.integration_id AND i.provider='playo'
  JOIN resource_sports rs ON rs.organization_id=m.organization_id AND rs.property_id=m.property_id AND rs.resource_id=m.resource_id;
UPDATE partner_integrations SET settings='{"holdSeconds":300,"missingEndTime":"native_slot","timezone":"Asia/Kolkata","currency":"INR"}'
  WHERE provider='playo' AND environment='local';
CREATE TABLE playo_entry_identities (
  organization_id uuid NOT NULL,
  integration_id uuid NOT NULL,
  property_id uuid NOT NULL,
  operation_id uuid NOT NULL,
  playo_order_id varchar(64) NOT NULL,
  external_order_id varchar(64),
  external_booking_id varchar(64),
  playo_booking_id varchar(64),
  refund_receipt jsonb,
  PRIMARY KEY (organization_id,integration_id,playo_order_id),
  UNIQUE (organization_id,integration_id,external_order_id),
  UNIQUE (organization_id,integration_id,external_booking_id),
  UNIQUE (organization_id,integration_id,playo_booking_id),
  FOREIGN KEY (organization_id,operation_id) REFERENCES inventory_operations(organization_id,id),
  FOREIGN KEY (organization_id,integration_id,property_id) REFERENCES integration_properties(organization_id,integration_id,property_id)
);
