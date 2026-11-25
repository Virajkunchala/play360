-- Missing District amounts are unknown, never invented zero payments.
-- Preserve all previously recorded amounts and immutable receipts.
ALTER TABLE district_booking_details ALTER COLUMN reported_minor DROP NOT NULL;
