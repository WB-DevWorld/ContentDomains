-- M-220 (second part): the author of a post can recommend somebody else's service in it. Additive:
-- the previous API release never writes the new kind. Re-running is harmless.
-- 'own'                 the author's own product or service.
-- 'recommended'         somebody else's service, chosen by the author of the post.
-- 'third_party_service' a provider who added their own service to somebody else's post (M-037).
-- Rollback: UPDATE post_attachments SET status='inactive' WHERE kind='recommended', and leave the rest.
ALTER TABLE post_attachments DROP CONSTRAINT IF EXISTS post_attachments_kind_check;
-- lock-ok: a small table, with one row for each service in a post, written only when somebody puts one in or takes it off.
ALTER TABLE post_attachments ADD CONSTRAINT post_attachments_kind_check CHECK (kind IN ('own', 'recommended', 'third_party_service'));
-- The author says that they are paid or given something for it. Everybody sees that.
ALTER TABLE post_attachments ADD COLUMN IF NOT EXISTS paid_partnership boolean NOT NULL DEFAULT false;
-- The provider took their service off this post. The author cannot put it back.
ALTER TABLE post_attachments ADD COLUMN IF NOT EXISTS declined_at timestamptz;
-- A post shows one product or service chosen by its author, their own or somebody else's.
-- lock-ok: a small table, with one row for each service in a post, written only when somebody puts one in or takes it off.
CREATE UNIQUE INDEX IF NOT EXISTS post_attachments_one_by_author ON post_attachments(post_id) WHERE kind IN ('own', 'recommended') AND status = 'active';
-- lock-ok: a small table, with one row for each service in a post, written only when somebody puts one in or takes it off.
CREATE INDEX IF NOT EXISTS post_attachments_recommended ON post_attachments(offering_id) WHERE kind = 'recommended' AND status = 'active';
