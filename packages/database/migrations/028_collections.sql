CREATE TABLE collection_windows (
 id uuid PRIMARY KEY,organization_id uuid NOT NULL,property_id uuid NOT NULL,environment text NOT NULL CHECK(environment IN ('local','sandbox','production')),
 started_at timestamptz NOT NULL DEFAULT now(),ended_at timestamptz,actor_id uuid NOT NULL,
 FOREIGN KEY(organization_id,property_id) REFERENCES properties(organization_id,id),FOREIGN KEY(organization_id,actor_id) REFERENCES staff_users(organization_id,id),CHECK(ended_at IS NULL OR ended_at>=started_at)
);
CREATE UNIQUE INDEX collection_window_open ON collection_windows(organization_id,property_id,environment) WHERE ended_at IS NULL;
CREATE TABLE collection_receipts (
 id uuid PRIMARY KEY,organization_id uuid NOT NULL,property_id uuid NOT NULL,environment text NOT NULL CHECK(environment IN ('local','sandbox','production')),
 reference varchar(64) NOT NULL,target_kind text NOT NULL CHECK(target_kind IN ('walk_in','goods_sale','rental','membership')),target_id uuid NOT NULL,
 direction text NOT NULL CHECK(direction IN ('collection','refund','reversal')),original_id uuid REFERENCES collection_receipts(id),
 cash_minor bigint NOT NULL CHECK(cash_minor BETWEEN 0 AND 9007199254740991),upi_minor bigint NOT NULL CHECK(upi_minor BETWEEN 0 AND 9007199254740991),
 upi_reference varchar(100),reason varchar(500) NOT NULL DEFAULT '',request_hash text NOT NULL,actor_id uuid NOT NULL,balance_actor_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(cash_minor+upi_minor BETWEEN 1 AND 9007199254740991),CHECK((direction='collection' AND original_id IS NULL) OR (direction IN ('refund','reversal') AND original_id IS NOT NULL)),
 UNIQUE(organization_id,property_id,environment,reference),UNIQUE(organization_id,property_id,environment,id),FOREIGN KEY(organization_id,property_id,environment,original_id) REFERENCES collection_receipts(organization_id,property_id,environment,id),FOREIGN KEY(organization_id,property_id) REFERENCES properties(organization_id,id),FOREIGN KEY(organization_id,actor_id) REFERENCES staff_users(organization_id,id),FOREIGN KEY(organization_id,balance_actor_id) REFERENCES staff_users(organization_id,id)
);
CREATE UNIQUE INDEX collection_upi_reference ON collection_receipts(organization_id,property_id,environment,upi_reference) WHERE direction='collection' AND upi_reference IS NOT NULL;
CREATE INDEX collection_target ON collection_receipts(organization_id,property_id,environment,target_kind,target_id);
CREATE INDEX collection_actor_date ON collection_receipts(organization_id,property_id,environment,actor_id,created_at);
CREATE TABLE cash_closings (
 organization_id uuid NOT NULL,property_id uuid NOT NULL,environment text NOT NULL CHECK(environment IN ('local','sandbox','production')),actor_id uuid NOT NULL,business_date date NOT NULL,version integer NOT NULL CHECK(version>0),
 opening_minor bigint NOT NULL CHECK(opening_minor BETWEEN 0 AND 9007199254740991),expected_minor bigint NOT NULL,counted_minor bigint NOT NULL CHECK(counted_minor BETWEEN 0 AND 9007199254740991),handover_minor bigint NOT NULL CHECK(handover_minor BETWEEN 0 AND counted_minor),
 note varchar(500) NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),reopened_at timestamptz,reopened_by uuid,acknowledged_at timestamptz,acknowledged_by uuid,
 PRIMARY KEY(organization_id,property_id,environment,actor_id,business_date,version),FOREIGN KEY(organization_id,property_id) REFERENCES properties(organization_id,id),FOREIGN KEY(organization_id,actor_id) REFERENCES staff_users(organization_id,id),FOREIGN KEY(organization_id,reopened_by) REFERENCES staff_users(organization_id,id),FOREIGN KEY(organization_id,acknowledged_by) REFERENCES staff_users(organization_id,id)
);
CREATE UNIQUE INDEX cash_closing_current ON cash_closings(organization_id,property_id,environment,actor_id,business_date) WHERE reopened_at IS NULL;
CREATE TABLE collection_bank_reviews (
 organization_id uuid NOT NULL,property_id uuid NOT NULL,environment text NOT NULL CHECK(environment IN ('local','sandbox','production')),receipt_id uuid NOT NULL REFERENCES collection_receipts(id),version integer NOT NULL CHECK(version>0),state text NOT NULL CHECK(state IN ('checked','unresolved')),
 note varchar(500) NOT NULL,actor_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(receipt_id,version),FOREIGN KEY(organization_id,property_id,environment,receipt_id) REFERENCES collection_receipts(organization_id,property_id,environment,id),FOREIGN KEY(organization_id,actor_id) REFERENCES staff_users(organization_id,id)
);
