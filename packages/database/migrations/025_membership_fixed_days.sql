-- Existing plans/receipts retain calendar-month semantics (NULL).
ALTER TABLE membership_plans ADD COLUMN duration_days integer CHECK(duration_days BETWEEN 1 AND 3660);
ALTER TABLE membership_transactions ADD COLUMN duration_days integer CHECK(duration_days BETWEEN 1 AND 3660);
