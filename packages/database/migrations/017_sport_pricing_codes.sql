CREATE TABLE sport_rate_versions (
 organization_id uuid NOT NULL, property_id uuid NOT NULL, sport text NOT NULL,
 version integer NOT NULL CHECK(version>0), slot_minutes integer NOT NULL CHECK(slot_minutes BETWEEN 1 AND 1440),
 weekday_minor bigint NOT NULL CHECK(weekday_minor BETWEEN 0 AND 9007199254740991),
 weekend_minor bigint NOT NULL CHECK(weekend_minor BETWEEN 0 AND 9007199254740991),
 weekend_days integer[] NOT NULL CHECK(cardinality(weekend_days) BETWEEN 1 AND 6 AND weekend_days <@ ARRAY[0,1,2,3,4,5,6]),
 actor_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,property_id,sport,version),
 FOREIGN KEY(organization_id,property_id) REFERENCES properties(organization_id,id),
 FOREIGN KEY(organization_id,actor_id) REFERENCES staff_users(organization_id,id)
);
ALTER TABLE resources ADD COLUMN tracking_code varchar(16);
WITH numbered AS (
 SELECT r.organization_id,r.property_id,r.id,
 CASE min(rs.sport) WHEN 'badminton' THEN 'BT' WHEN 'table_tennis' THEN 'TT' WHEN 'snooker' THEN 'SN' WHEN 'cricket' THEN 'CR' ELSE 'RS' END AS prefix
 FROM resources r JOIN resource_sports rs ON rs.organization_id=r.organization_id AND rs.property_id=r.property_id AND rs.resource_id=r.id GROUP BY r.organization_id,r.property_id,r.id
),codes AS (
 SELECT *,row_number() OVER(PARTITION BY organization_id,property_id,prefix ORDER BY id) AS n FROM numbered
) UPDATE resources r SET tracking_code=c.prefix||lpad(c.n::text,GREATEST(2,length(c.n::text)),'0') FROM codes c WHERE r.organization_id=c.organization_id AND r.property_id=c.property_id AND r.id=c.id;
CREATE UNIQUE INDEX resource_tracking_code ON resources(organization_id,property_id,tracking_code) WHERE tracking_code IS NOT NULL;
CREATE FUNCTION assign_resource_tracking_code() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE prefix text; seq integer;
BEGIN
 prefix:=CASE NEW.sport WHEN 'badminton' THEN 'BT' WHEN 'table_tennis' THEN 'TT' WHEN 'snooker' THEN 'SN' WHEN 'cricket' THEN 'CR' ELSE 'RS' END;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.organization_id::text||NEW.property_id::text||prefix,0));
 IF EXISTS(SELECT 1 FROM resources WHERE organization_id=NEW.organization_id AND property_id=NEW.property_id AND id=NEW.resource_id AND tracking_code IS NULL) THEN
  SELECT COALESCE(max(substring(tracking_code FROM 3)::int),0)+1 INTO seq FROM resources WHERE organization_id=NEW.organization_id AND property_id=NEW.property_id AND tracking_code~('^'||prefix||'[0-9]+$');
  UPDATE resources SET tracking_code=prefix||lpad(seq::text,GREATEST(2,length(seq::text)),'0') WHERE organization_id=NEW.organization_id AND property_id=NEW.property_id AND id=NEW.resource_id AND tracking_code IS NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER resource_sport_tracking_code AFTER INSERT ON resource_sports FOR EACH ROW EXECUTE FUNCTION assign_resource_tracking_code();
