CREATE TABLE snooker_table_rate_versions (
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  resource_id varchar(64) NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  weekday_minor bigint CHECK (weekday_minor BETWEEN 0 AND 9007199254740991),
  weekend_minor bigint CHECK (weekend_minor BETWEEN 0 AND 9007199254740991),
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, property_id, resource_id, version),
  FOREIGN KEY (organization_id, property_id, resource_id)
    REFERENCES resources(organization_id, property_id, id),
  FOREIGN KEY (organization_id, actor_id) REFERENCES staff_users(organization_id, id),
  CHECK ((weekday_minor IS NULL) = (weekend_minor IS NULL))
);

ALTER TABLE snooker_sessions
  DROP CONSTRAINT snooker_sessions_rate_source_check,
  ADD CONSTRAINT snooker_sessions_rate_source_check
    CHECK (rate_source IN ('sport', 'resource', 'snooker_table'));
