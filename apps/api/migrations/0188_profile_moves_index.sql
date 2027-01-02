-- M-241: every change somebody makes asks whether their own account began when they handed their profile to an
-- organisation, and audit_events has no index on the account. This one holds only those few rows.
-- lock-ok: one read of audit_events, and almost no rows to write.
CREATE INDEX IF NOT EXISTS audit_events_profile_moved ON audit_events(account_id) WHERE action='account.fresh_start_after_move';
