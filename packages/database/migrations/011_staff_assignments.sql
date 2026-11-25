ALTER TABLE staff_users ADD COLUMN access_version integer NOT NULL DEFAULT 1 CHECK(access_version>0);
ALTER TABLE staff_access_audit ADD COLUMN old_role text CHECK(old_role IN ('manager','receptionist'));
ALTER TABLE staff_access_audit ADD COLUMN new_role text CHECK(new_role IN ('manager','receptionist'));
