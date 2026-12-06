CREATE TABLE payment_qr_profiles (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL, property_id uuid NOT NULL, environment text NOT NULL CHECK(environment IN ('local','sandbox','production')),
 name varchar(80) NOT NULL, image_data text NOT NULL, sport_keys text[] NOT NULL DEFAULT '{}', general_default boolean NOT NULL DEFAULT false,
 enabled boolean NOT NULL DEFAULT true, version integer NOT NULL DEFAULT 1, actor_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(name<>''), CHECK(image_data ~ '^data:image/(png|jpeg);base64,'), CHECK(cardinality(sport_keys)<=20),
 UNIQUE(organization_id,property_id,environment,id), FOREIGN KEY(organization_id,property_id) REFERENCES properties(organization_id,id), FOREIGN KEY(organization_id,actor_id) REFERENCES staff_users(organization_id,id)
);
CREATE UNIQUE INDEX payment_qr_one_general ON payment_qr_profiles(organization_id,property_id,environment) WHERE general_default;
CREATE INDEX payment_qr_profiles_scope ON payment_qr_profiles(organization_id,property_id,environment,enabled);
ALTER TABLE collection_receipts ADD COLUMN upi_qr_profile_id uuid;
ALTER TABLE collection_receipts ADD COLUMN upi_qr_snapshot jsonb;
ALTER TABLE collection_receipts ADD CONSTRAINT collection_receipt_qr_scope FOREIGN KEY(organization_id,property_id,environment,upi_qr_profile_id) REFERENCES payment_qr_profiles(organization_id,property_id,environment,id);
ALTER TABLE collection_receipts ADD CONSTRAINT collection_receipt_qr_consistency CHECK((upi_qr_profile_id IS NULL AND upi_qr_snapshot IS NULL) OR (upi_qr_profile_id IS NOT NULL AND upi_qr_snapshot IS NOT NULL));
