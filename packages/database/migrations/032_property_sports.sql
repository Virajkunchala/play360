CREATE TABLE property_sports (
 organization_id uuid NOT NULL, property_id uuid NOT NULL, sport text NOT NULL CHECK(sport ~ '^[a-z_]+$'),
 PRIMARY KEY(organization_id,property_id,sport), FOREIGN KEY(organization_id,property_id) REFERENCES properties(organization_id,id)
);
INSERT INTO property_sports(organization_id,property_id,sport) SELECT DISTINCT organization_id,property_id,sport FROM resource_sports ON CONFLICT DO NOTHING;
