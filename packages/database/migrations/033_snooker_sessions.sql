CREATE TABLE snooker_sessions (
  operation_id uuid PRIMARY KEY,
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  resource_id varchar(64) NOT NULL,
  environment text NOT NULL CHECK (environment IN ('local','sandbox','production')),
  business_date date NOT NULL,
  started_at timestamptz NOT NULL,
  initial_rate_minor bigint NOT NULL CHECK (initial_rate_minor >= 0),
  rate_version integer NOT NULL,
  rate_source text NOT NULL CHECK (rate_source IN ('sport','resource')),
  extension_count integer NOT NULL DEFAULT 0 CHECK (extension_count BETWEEN 0 AND 46),
  authorized_until timestamptz NOT NULL,
  ended_at timestamptz,
  ended_by uuid,
  finish_hash text,
  UNIQUE(organization_id,operation_id),
  FOREIGN KEY (organization_id,operation_id) REFERENCES inventory_operations(organization_id,id),
  FOREIGN KEY (organization_id,property_id,resource_id) REFERENCES resources(organization_id,property_id,id),
  FOREIGN KEY (organization_id,ended_by) REFERENCES staff_users(organization_id,id),
  CHECK (authorized_until = started_at + interval '60 minutes' + extension_count * interval '30 minutes'),
  CHECK ((ended_at IS NULL AND ended_by IS NULL AND finish_hash IS NULL)
     OR (ended_at >= started_at AND ended_at IS NOT NULL AND ended_by IS NOT NULL AND finish_hash IS NOT NULL))
);

-- Inventory is shared per physical resource, including environments in a shared database.
CREATE UNIQUE INDEX one_open_snooker_session
  ON snooker_sessions(organization_id,property_id,resource_id) WHERE ended_at IS NULL;

CREATE TABLE snooker_session_extensions (
  operation_id uuid NOT NULL,
  extension_number integer NOT NULL CHECK (extension_number > 0),
  request_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(operation_id,extension_number),
  UNIQUE(operation_id,request_id),
  FOREIGN KEY (organization_id,operation_id) REFERENCES snooker_sessions(organization_id,operation_id),
  FOREIGN KEY (organization_id,actor_id) REFERENCES staff_users(organization_id,id)
);

ALTER TABLE staff_booking_prices ALTER COLUMN quote_id DROP NOT NULL;
ALTER TABLE staff_booking_prices
  ADD COLUMN snooker_session_id uuid REFERENCES snooker_sessions(operation_id),
  ADD CHECK ((quote_id IS NOT NULL AND snooker_session_id IS NULL)
     OR (quote_id IS NULL AND snooker_session_id IS NOT NULL AND snooker_session_id = operation_id));

-- An overdue live session still occupies elapsed court time. Existing allocations
-- take precedence, and time after the current clock remains open for advance bookings.
CREATE VIEW snooker_overrun_cells AS
 SELECT c.id AS cell_id,t.operation_id,o.public_id,t.environment
 FROM snooker_sessions t
 JOIN inventory_operations o ON o.id=t.operation_id
 JOIN inventory_cells c ON c.organization_id=t.organization_id
   AND c.property_id=t.property_id AND c.resource_id=t.resource_id AND c.business_date>=t.business_date
 WHERE t.ended_at IS NULL AND t.authorized_until<statement_timestamp()
   AND c.business_date<=(statement_timestamp() AT TIME ZONE 'Asia/Kolkata')::date
   AND (c.business_date::timestamp + c.end_minute * interval '1 minute') AT TIME ZONE 'Asia/Kolkata' > t.authorized_until
   AND (c.business_date::timestamp + c.start_minute * interval '1 minute') AT TIME ZONE 'Asia/Kolkata' <= statement_timestamp();
