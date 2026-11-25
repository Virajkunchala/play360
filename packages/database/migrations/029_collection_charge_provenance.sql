-- Capture tracking at insertion instead of inferring it from transaction timestamps.
ALTER TABLE inventory_operations ADD COLUMN collection_window_id uuid REFERENCES collection_windows(id);
ALTER TABLE goods_transactions ADD COLUMN collection_window_id uuid REFERENCES collection_windows(id);
ALTER TABLE equipment_rentals ADD COLUMN collection_window_id uuid REFERENCES collection_windows(id);
ALTER TABLE membership_transactions ADD COLUMN collection_window_id uuid REFERENCES collection_windows(id);
CREATE FUNCTION capture_collection_window() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE location_id uuid; runtime_environment text;
BEGIN
 IF TG_TABLE_NAME='inventory_operations' THEN
  location_id:=NEW.staff_property_id;runtime_environment:=NEW.staff_environment;
 ELSE
  location_id:=NEW.property_id;runtime_environment:=NEW.environment;
 END IF;
 NEW.collection_window_id:=NULL;
 IF location_id IS NOT NULL AND runtime_environment IS NOT NULL THEN
  SELECT id INTO NEW.collection_window_id FROM collection_windows
   WHERE organization_id=NEW.organization_id AND property_id=location_id AND environment=runtime_environment AND ended_at IS NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER capture_booking_collection BEFORE INSERT ON inventory_operations FOR EACH ROW EXECUTE FUNCTION capture_collection_window();
CREATE TRIGGER capture_goods_collection BEFORE INSERT ON goods_transactions FOR EACH ROW EXECUTE FUNCTION capture_collection_window();
CREATE TRIGGER capture_rental_collection BEFORE INSERT ON equipment_rentals FOR EACH ROW EXECUTE FUNCTION capture_collection_window();
CREATE TRIGGER capture_membership_collection BEFORE INSERT ON membership_transactions FOR EACH ROW EXECUTE FUNCTION capture_collection_window();
