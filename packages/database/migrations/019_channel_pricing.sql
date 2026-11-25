ALTER TABLE sport_rate_versions ADD COLUMN channel text NOT NULL DEFAULT 'walk_in'
 CHECK(channel IN ('walk_in','khelomore','playo'));
ALTER TABLE sport_rate_versions DROP CONSTRAINT sport_rate_versions_pkey;
ALTER TABLE sport_rate_versions ADD PRIMARY KEY(organization_id,property_id,channel,sport,version);
-- Existing rates remain walk-in only. No partner prices are inferred from historical cells.
ALTER TABLE sport_rate_versions ALTER COLUMN actor_id DROP NOT NULL;
ALTER TABLE sport_rate_versions ADD COLUMN provenance text NOT NULL DEFAULT 'staff'
 CHECK(provenance IN ('staff','local_fixture'));
ALTER TABLE sport_rate_versions ADD CHECK(actor_id IS NOT NULL OR provenance='local_fixture');
