ALTER TABLE inventory_operations ADD COLUMN staff_source text NOT NULL DEFAULT 'walk_in'
 CHECK(staff_source IN ('walk_in','district'));
ALTER TABLE inventory_operations ADD CHECK(staff_source='walk_in' OR (integration_id IS NULL AND kind='booking'));
DROP INDEX staff_booking_reference;
CREATE UNIQUE INDEX staff_booking_reference ON inventory_operations(organization_id,staff_property_id,staff_environment,staff_source,external_reference) WHERE integration_id IS NULL;
CREATE TABLE district_booking_details (
 operation_id uuid PRIMARY KEY REFERENCES inventory_operations(id),
 reported_minor bigint NOT NULL CHECK(reported_minor BETWEEN 0 AND 9007199254740991),
 currency text NOT NULL DEFAULT 'INR' CHECK(currency='INR'),
 notification_source text NOT NULL CHECK(notification_source IN ('app','email')),
 request_hash text NOT NULL,
 review_state text NOT NULL DEFAULT 'needs_review' CHECK(review_state IN ('needs_review','checked','unresolved')),
 review_version integer NOT NULL DEFAULT 0 CHECK(review_version>=0), review_note text NOT NULL DEFAULT '',
 reviewed_by uuid REFERENCES staff_users(id), reviewed_at timestamptz,
 cancellation_reason text, cancelled_by uuid REFERENCES staff_users(id), cancelled_at timestamptz
);
