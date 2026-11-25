ALTER TABLE inventory_operations ALTER COLUMN integration_id DROP NOT NULL;
ALTER TABLE inventory_operations ADD COLUMN staff_property_id uuid;
ALTER TABLE inventory_operations ADD COLUMN staff_actor_id uuid;
ALTER TABLE inventory_operations ADD COLUMN staff_environment text CHECK(staff_environment IN ('local','sandbox','production'));
ALTER TABLE inventory_operations ADD FOREIGN KEY(organization_id,staff_property_id) REFERENCES properties(organization_id,id);
ALTER TABLE inventory_operations ADD FOREIGN KEY(organization_id,staff_actor_id) REFERENCES staff_users(organization_id,id);
ALTER TABLE inventory_operations ADD CHECK((integration_id IS NOT NULL AND staff_property_id IS NULL AND staff_actor_id IS NULL AND staff_environment IS NULL)
 OR (integration_id IS NULL AND staff_property_id IS NOT NULL AND staff_actor_id IS NOT NULL AND staff_environment IS NOT NULL));
CREATE UNIQUE INDEX staff_booking_reference ON inventory_operations(organization_id,staff_property_id,external_reference) WHERE integration_id IS NULL;
CREATE TABLE staff_booking_prices (
 operation_id uuid PRIMARY KEY REFERENCES inventory_operations(id), quote_id uuid NOT NULL REFERENCES local_pricing_quotes(id),
 minimum_minor bigint NOT NULL CHECK(minimum_minor>=0), charged_minor bigint NOT NULL CHECK(charged_minor>=minimum_minor),
 currency text NOT NULL CHECK(currency='INR'), config_version integer NOT NULL, entries jsonb NOT NULL,
 request_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
