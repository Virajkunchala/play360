ALTER TABLE membership_transactions ADD COLUMN environment text CHECK(environment IN ('local','sandbox','production'));
CREATE INDEX membership_activity_scope ON membership_transactions(organization_id,property_id,environment,created_at);
