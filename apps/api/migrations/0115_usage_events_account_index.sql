-- The monthly AI article count (M-146) reads one account's events of one kind this month.
-- Without this index it reads the whole table. Additive only. Rollback: drop the index.
CREATE INDEX IF NOT EXISTS usage_events_account_kind_month ON usage_events(account_id, kind, created_at);
