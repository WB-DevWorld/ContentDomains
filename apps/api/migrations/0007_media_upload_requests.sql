-- Existing reservations remain valid. New clients can safely repeat a request
-- whose response was lost without reserving the same storage a second time.
ALTER TABLE media_assets ADD COLUMN client_request_id uuid;
-- Preserve the exact original selected for processing when a storage provider
-- supplies immutable versions, including an earlier ambiguous Copy response.
ALTER TABLE media_assets ADD COLUMN original_version_id text;
CREATE UNIQUE INDEX media_upload_request
 ON media_assets(account_id,client_request_id) WHERE client_request_id IS NOT NULL;
