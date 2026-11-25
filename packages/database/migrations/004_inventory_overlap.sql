-- Protect against overlapping cells even when future schedule code changes.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE inventory_cells ADD CONSTRAINT inventory_cells_no_overlap EXCLUDE USING gist (
  organization_id WITH =,
  property_id WITH =,
  resource_id WITH =,
  business_date WITH =,
  int4range(start_minute,end_minute,'[)') WITH &&
);

