CREATE TABLE membership_slot_reservations (
  operation_id uuid PRIMARY KEY,
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  plan_id uuid NOT NULL,
  plan_name text NOT NULL,
  notes text NOT NULL CHECK (char_length(notes) <= 500),
  released_by uuid,
  released_at timestamptz,
  district_closed_by uuid,
  district_closed_at timestamptz,
  district_release_checked_by uuid,
  district_release_checked_at timestamptz,
  FOREIGN KEY (organization_id,operation_id) REFERENCES inventory_operations(organization_id,id),
  FOREIGN KEY (organization_id,property_id,plan_id) REFERENCES membership_plans(organization_id,property_id,id),
  FOREIGN KEY (organization_id,released_by) REFERENCES staff_users(organization_id,id),
  FOREIGN KEY (organization_id,district_closed_by) REFERENCES staff_users(organization_id,id),
  FOREIGN KEY (organization_id,district_release_checked_by) REFERENCES staff_users(organization_id,id),
  CHECK ((released_by IS NULL) = (released_at IS NULL)),
  CHECK ((district_closed_by IS NULL) = (district_closed_at IS NULL)),
  CHECK ((district_release_checked_by IS NULL) = (district_release_checked_at IS NULL)),
  CHECK (district_release_checked_at IS NULL OR released_at IS NOT NULL)
);

CREATE INDEX membership_slot_reservation_property
  ON membership_slot_reservations(organization_id,property_id,operation_id);
