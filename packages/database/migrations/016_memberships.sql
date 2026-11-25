CREATE TABLE membership_settings (
 organization_id uuid NOT NULL, property_id uuid NOT NULL, enabled boolean NOT NULL DEFAULT false,
 version integer NOT NULL CHECK(version>0), actor_id uuid NOT NULL,
 PRIMARY KEY(organization_id,property_id),
 FOREIGN KEY(organization_id,property_id) REFERENCES properties(organization_id,id),
 FOREIGN KEY(organization_id,actor_id) REFERENCES staff_users(organization_id,id)
);
CREATE TABLE membership_plans (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL, property_id uuid NOT NULL,
 name text NOT NULL, version integer NOT NULL CHECK(version>0), months integer NOT NULL CHECK(months BETWEEN 1 AND 36),
 base_minor bigint NOT NULL CHECK(base_minor BETWEEN 0 AND 9007199254740991), active boolean NOT NULL DEFAULT true,
 UNIQUE(organization_id,property_id,id), FOREIGN KEY(organization_id,property_id) REFERENCES properties(organization_id,id)
);
CREATE TABLE customer_members (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL, property_id uuid NOT NULL, name text NOT NULL, mobile text NOT NULL,
 UNIQUE(organization_id,property_id,id), FOREIGN KEY(organization_id,property_id) REFERENCES properties(organization_id,id)
);
CREATE TABLE member_subscriptions (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL, property_id uuid NOT NULL, member_id uuid NOT NULL, plan_id uuid NOT NULL,
 valid_from date NOT NULL, valid_until date NOT NULL CHECK(valid_until>valid_from),
 recurring_minor bigint CHECK(recurring_minor BETWEEN 0 AND 9007199254740991), agreement_version integer NOT NULL DEFAULT 0,
 approved_by uuid, UNIQUE(organization_id,property_id,member_id,plan_id), UNIQUE(organization_id,property_id,id),
 FOREIGN KEY(organization_id,property_id,member_id) REFERENCES customer_members(organization_id,property_id,id),
 FOREIGN KEY(organization_id,property_id,plan_id) REFERENCES membership_plans(organization_id,property_id,id),
 FOREIGN KEY(organization_id,approved_by) REFERENCES staff_users(organization_id,id)
);
CREATE TABLE membership_transactions (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL, property_id uuid NOT NULL, member_id uuid NOT NULL, plan_id uuid NOT NULL,
 reference varchar(64) NOT NULL, request_hash text NOT NULL, action text NOT NULL CHECK(action IN ('sale','renewal')),
 state text NOT NULL CHECK(state IN ('pending','completed','rejected')),
 plan_version integer NOT NULL, months integer NOT NULL CHECK(months BETWEEN 1 AND 36), base_minor bigint NOT NULL,
 currency text NOT NULL DEFAULT 'INR' CHECK(currency='INR'),
 minimum_minor bigint NOT NULL, amount_minor bigint NOT NULL CHECK(amount_minor BETWEEN 0 AND 9007199254740991),
 paid_minor bigint NOT NULL CHECK(paid_minor=amount_minor), agreement_version integer NOT NULL,
 requester_id uuid NOT NULL, approver_id uuid, subscription_id uuid, valid_from date, valid_until date,
 created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz,
 UNIQUE(organization_id,property_id,reference),
 FOREIGN KEY(organization_id,property_id,member_id) REFERENCES customer_members(organization_id,property_id,id),
 FOREIGN KEY(organization_id,property_id,plan_id) REFERENCES membership_plans(organization_id,property_id,id),
 FOREIGN KEY(organization_id,property_id,subscription_id) REFERENCES member_subscriptions(organization_id,property_id,id),
 FOREIGN KEY(organization_id,requester_id) REFERENCES staff_users(organization_id,id),
 FOREIGN KEY(organization_id,approver_id) REFERENCES staff_users(organization_id,id)
);
