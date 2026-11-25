ALTER TABLE inventory_events ADD COLUMN attempts integer NOT NULL DEFAULT 0;
ALTER TABLE inventory_events ADD COLUMN next_attempt_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE inventory_events ADD COLUMN failed_at timestamptz;
ALTER TABLE inventory_events ADD COLUMN last_error_code text;
CREATE INDEX inventory_events_pending ON inventory_events(next_attempt_at,id) WHERE delivered_at IS NULL AND failed_at IS NULL;
CREATE TABLE operational_activity (
  event_id bigint NOT NULL REFERENCES inventory_events(id),
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  operation_id uuid NOT NULL,
  event_type text NOT NULL,
  current_state text NOT NULL,
  source_provider text NOT NULL,
  occurred_at timestamptz NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id,property_id),
  FOREIGN KEY (organization_id,property_id) REFERENCES properties(organization_id,id),
  FOREIGN KEY (organization_id,operation_id) REFERENCES inventory_operations(organization_id,id)
);
CREATE TABLE worker_instances (
  id uuid PRIMARY KEY,
  environment text NOT NULL CHECK (environment IN ('local','sandbox','production')),
  status text NOT NULL CHECK (status IN ('running','error','stopped')),
  started_at timestamptz NOT NULL DEFAULT now(),
  heartbeat_at timestamptz NOT NULL DEFAULT now(),
  processed_events bigint NOT NULL DEFAULT 0,
  expired_holds bigint NOT NULL DEFAULT 0,
  last_error_code text
);
CREATE TABLE property_operations_settings (
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  outbox_lag_seconds integer NOT NULL DEFAULT 60 CHECK (outbox_lag_seconds BETWEEN 1 AND 86400),
  expiry_lag_seconds integer NOT NULL DEFAULT 30 CHECK (expiry_lag_seconds BETWEEN 1 AND 3600),
  pending_event_limit integer NOT NULL DEFAULT 100 CHECK (pending_event_limit BETWEEN 1 AND 100000),
  PRIMARY KEY (organization_id,property_id),
  FOREIGN KEY (organization_id,property_id) REFERENCES properties(organization_id,id)
);
CREATE TABLE operational_issues (
  id uuid PRIMARY KEY,
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  environment text NOT NULL,
  fingerprint text NOT NULL,
  kind text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('warning','critical')),
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open','acknowledged','resolved')),
  operation_id uuid,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  acknowledged_by uuid,
  UNIQUE (organization_id,property_id,environment,fingerprint),
  FOREIGN KEY (organization_id,property_id) REFERENCES properties(organization_id,id),
  FOREIGN KEY (organization_id,operation_id) REFERENCES inventory_operations(organization_id,id)
);
CREATE TABLE operations_credentials (
  id uuid PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES organizations(id),
  environment text NOT NULL CHECK (environment IN ('local','sandbox','production')),
  selector text NOT NULL UNIQUE,
  salt text NOT NULL,
  verifier text NOT NULL,
  permissions text[] NOT NULL,
  label text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  UNIQUE (id,organization_id)
);
CREATE TABLE operations_credential_properties (
  credential_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  property_id uuid NOT NULL,
  PRIMARY KEY (credential_id,property_id),
  FOREIGN KEY (credential_id,organization_id) REFERENCES operations_credentials(id,organization_id),
  FOREIGN KEY (organization_id,property_id) REFERENCES properties(organization_id,id)
);
ALTER TABLE operational_issues ADD FOREIGN KEY (acknowledged_by) REFERENCES operations_credentials(id);
CREATE TABLE operations_rate_windows (
  credential_id uuid NOT NULL REFERENCES operations_credentials(id),
  window_second bigint NOT NULL,
  request_count integer NOT NULL,
  PRIMARY KEY (credential_id,window_second)
);
