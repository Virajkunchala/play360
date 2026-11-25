CREATE TABLE partner_venue_mappings (
  organization_id uuid NOT NULL,
  integration_id uuid NOT NULL,
  external_venue_id varchar(64) NOT NULL,
  property_id uuid NOT NULL,
  PRIMARY KEY (organization_id,integration_id,external_venue_id),
  UNIQUE (organization_id,integration_id,external_venue_id,property_id),
  FOREIGN KEY (organization_id,integration_id,property_id) REFERENCES integration_properties(organization_id,integration_id,property_id)
);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM partner_resource_mappings GROUP BY organization_id,integration_id,external_venue_id HAVING count(DISTINCT property_id)>1) THEN
    RAISE EXCEPTION 'Ambiguous venue mappings require explicit repair';
  END IF;
END $$;
INSERT INTO partner_venue_mappings SELECT DISTINCT organization_id,integration_id,external_venue_id,property_id FROM partner_resource_mappings;
ALTER TABLE partner_resource_mappings ADD FOREIGN KEY (organization_id,integration_id,external_venue_id,property_id)
  REFERENCES partner_venue_mappings(organization_id,integration_id,external_venue_id,property_id);
ALTER TABLE inventory_operations ADD COLUMN customer jsonb;
ALTER TABLE inventory_operations ADD COLUMN wire_response jsonb;
CREATE TABLE credential_rate_windows (
  credential_id uuid NOT NULL REFERENCES partner_credentials(id),
  window_second bigint NOT NULL,
  request_count integer NOT NULL,
  PRIMARY KEY (credential_id,window_second)
);
