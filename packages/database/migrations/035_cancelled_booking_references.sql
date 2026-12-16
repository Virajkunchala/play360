CREATE TABLE cancelled_booking_references (
  organization_id uuid NOT NULL,
  integration_id uuid NOT NULL,
  external_reference varchar(64) NOT NULL CHECK (char_length(external_reference) > 0),
  property_id uuid NOT NULL,
  cancelled_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,integration_id,external_reference,property_id),
  FOREIGN KEY (organization_id,integration_id,property_id)
    REFERENCES integration_properties(organization_id,integration_id,property_id)
);
