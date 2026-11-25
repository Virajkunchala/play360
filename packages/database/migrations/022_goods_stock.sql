CREATE TABLE goods_settings (
 organization_id uuid NOT NULL,property_id uuid NOT NULL,environment text NOT NULL CHECK(environment IN ('local','sandbox','production')),
 enabled boolean NOT NULL DEFAULT false,version integer NOT NULL DEFAULT 1 CHECK(version>0),
 PRIMARY KEY(organization_id,property_id,environment),FOREIGN KEY(organization_id,property_id) REFERENCES properties(organization_id,id)
);
CREATE TABLE goods_items (
 id uuid PRIMARY KEY,organization_id uuid NOT NULL,property_id uuid NOT NULL,environment text NOT NULL,
 sku varchar(64) NOT NULL,name varchar(160) NOT NULL,category varchar(80) NOT NULL,unit varchar(24) NOT NULL,
 sale_minor bigint NOT NULL CHECK(sale_minor BETWEEN 0 AND 9007199254740991),
 available integer NOT NULL DEFAULT 0 CHECK(available BETWEEN 0 AND 1000000000),
 reorder_level integer NOT NULL DEFAULT 0 CHECK(reorder_level BETWEEN 0 AND 1000000000),
 active boolean NOT NULL DEFAULT true,version integer NOT NULL DEFAULT 1 CHECK(version>0),creation_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organization_id,property_id,environment,sku),UNIQUE(organization_id,property_id,environment,id),
 FOREIGN KEY(organization_id,property_id) REFERENCES properties(organization_id,id),
 CHECK(environment IN ('local','sandbox','production'))
);
CREATE TABLE goods_transactions (
 id uuid PRIMARY KEY,seq bigserial UNIQUE,organization_id uuid NOT NULL,property_id uuid NOT NULL,environment text NOT NULL,
 reference varchar(64) NOT NULL,kind text NOT NULL CHECK(kind IN ('purchase','sale','adjustment','opening')),
 item_id uuid NOT NULL,quantity integer NOT NULL CHECK(quantity BETWEEN -1000000 AND 1000000 AND quantity<>0),
 stock_delta integer NOT NULL,unit_minor bigint NOT NULL CHECK(unit_minor>=0),total_minor bigint NOT NULL CHECK(total_minor>=0),
 business_date date NOT NULL,supplier varchar(160) NOT NULL DEFAULT '',invoice varchar(100) NOT NULL DEFAULT '',reason text NOT NULL DEFAULT '',
 item_snapshot jsonb NOT NULL,request_hash text NOT NULL,response jsonb NOT NULL,actor_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),CHECK(kind='adjustment' OR quantity>0),
 UNIQUE(organization_id,property_id,environment,reference),
 FOREIGN KEY(organization_id,property_id,environment,item_id) REFERENCES goods_items(organization_id,property_id,environment,id),
 FOREIGN KEY(organization_id,actor_id) REFERENCES staff_users(organization_id,id)
);
CREATE INDEX goods_property_history ON goods_transactions(organization_id,property_id,environment,seq DESC);
CREATE TABLE goods_import_drafts (
 id uuid PRIMARY KEY,organization_id uuid NOT NULL,property_id uuid NOT NULL,environment text NOT NULL,
 actor_id uuid NOT NULL,payload jsonb NOT NULL,expires_at timestamptz NOT NULL DEFAULT now()+interval '30 minutes',
 result jsonb,created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(organization_id,property_id) REFERENCES properties(organization_id,id),
 FOREIGN KEY(organization_id,actor_id) REFERENCES staff_users(organization_id,id)
);
