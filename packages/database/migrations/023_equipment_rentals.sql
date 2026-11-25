ALTER TABLE goods_items ADD COLUMN rental_out integer NOT NULL DEFAULT 0 CHECK(rental_out>=0);
ALTER TABLE goods_items ADD CONSTRAINT goods_total_stock_limit CHECK(available::bigint+rental_out<=1000000000);
CREATE TABLE equipment_rates (
 organization_id uuid NOT NULL,property_id uuid NOT NULL,environment text NOT NULL,item_id uuid NOT NULL,
 sport text NOT NULL CHECK(sport IN ('badminton','table_tennis')),hourly_minor bigint NOT NULL CHECK(hourly_minor BETWEEN 0 AND 9007199254740991),
 enabled boolean NOT NULL,version integer NOT NULL CHECK(version>0),
 PRIMARY KEY(organization_id,property_id,environment,item_id),
 FOREIGN KEY(organization_id,property_id,environment,item_id) REFERENCES goods_items(organization_id,property_id,environment,id)
);
CREATE TABLE equipment_rentals (
 id uuid PRIMARY KEY,organization_id uuid NOT NULL,property_id uuid NOT NULL,environment text NOT NULL,
 reference varchar(64) NOT NULL,request_hash text NOT NULL,response jsonb NOT NULL,
 operation_id uuid NOT NULL,resource_id text NOT NULL,booking_date date NOT NULL,
 item_id uuid NOT NULL,quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 1000000),returned integer NOT NULL DEFAULT 0 CHECK(returned>=0 AND returned<=quantity),
 minutes integer NOT NULL CHECK(minutes BETWEEN 1 AND 1440),hourly_minor bigint NOT NULL CHECK(hourly_minor>=0),
 total_minor bigint NOT NULL CHECK(total_minor BETWEEN 0 AND 9007199254740991),snapshot jsonb NOT NULL,actor_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organization_id,property_id,environment,reference),UNIQUE(organization_id,property_id,environment,id),
 FOREIGN KEY(organization_id,property_id,environment,item_id) REFERENCES goods_items(organization_id,property_id,environment,id),
 FOREIGN KEY(organization_id,operation_id) REFERENCES inventory_operations(organization_id,id),
 FOREIGN KEY(organization_id,property_id,resource_id) REFERENCES resources(organization_id,property_id,id),
 FOREIGN KEY(organization_id,actor_id) REFERENCES staff_users(organization_id,id)
);
CREATE INDEX equipment_rental_register ON equipment_rentals(organization_id,property_id,environment,created_at DESC,id);
CREATE TABLE equipment_returns (
 organization_id uuid NOT NULL,property_id uuid NOT NULL,environment text NOT NULL,reference varchar(64) NOT NULL,
 rental_id uuid NOT NULL,quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 1000000),request_hash text NOT NULL,response jsonb NOT NULL,
 actor_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,property_id,environment,reference),
 FOREIGN KEY(organization_id,property_id,environment,rental_id) REFERENCES equipment_rentals(organization_id,property_id,environment,id),
 FOREIGN KEY(organization_id,actor_id) REFERENCES staff_users(organization_id,id)
);
