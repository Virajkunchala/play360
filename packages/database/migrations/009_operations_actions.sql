CREATE TABLE operations_actions (
  id bigserial PRIMARY KEY,
  credential_id uuid NOT NULL REFERENCES operations_credentials(id),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  environment text NOT NULL,
  action text NOT NULL,
  event_id bigint REFERENCES inventory_events(id),
  issue_id uuid REFERENCES operational_issues(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
