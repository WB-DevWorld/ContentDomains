-- Additive indexes for lookups that scan whole tables today. No data changes.
-- Blocks are read in both directions; the primary key covers only the blocker side.
CREATE INDEX IF NOT EXISTS account_blocks_blocked ON account_blocks(blocked_account_id, blocker_account_id);
-- Media completion and library reads look up processing history by asset ID.
CREATE INDEX IF NOT EXISTS jobs_process_media_asset ON jobs((payload->>'assetId')) WHERE kind = 'process-media';
-- Review actions look up the publication job by post ID.
CREATE INDEX IF NOT EXISTS jobs_publish_post_post ON jobs((payload->>'postId')) WHERE kind = 'publish-post';
