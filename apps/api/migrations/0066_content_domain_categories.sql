-- Content domains staff manage without code (M-110). Each domain gets a display name, an
-- order and its own style categories. Staff can add new domains. A domain is open for posts
-- when it is switched on, has at least one style category and has a published ranking.
-- posts.style_category loses its Hair-only list from 0063: the API now checks a post's
-- category against its own domain's list. Existing rows are unchanged.
ALTER TABLE content_domains ADD COLUMN IF NOT EXISTS name text CHECK (name IS NULL OR char_length(name) BETWEEN 2 AND 60);
ALTER TABLE content_domains ADD COLUMN IF NOT EXISTS position integer;
ALTER TABLE content_domains ADD COLUMN IF NOT EXISTS style_categories text[] NOT NULL DEFAULT '{}'::text[]
  CHECK (cardinality(style_categories) <= 30);
ALTER TABLE content_domains ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES identities(id);
ALTER TABLE content_domains ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

UPDATE content_domains d SET name = v.name, position = v.position
FROM (VALUES
  ('hair', 'Hair', 1), ('tailoring', 'Tailoring & fashion', 2), ('nails', 'Nails', 3), ('makeup', 'Makeup', 4),
  ('event-styling', 'Event styling', 5), ('cakes', 'Cakes & celebration desserts', 6), ('photo-video', 'Photography & video', 7),
  ('interior-styling', 'Interior styling', 8), ('furniture', 'Furniture & joinery', 9), ('architecture', 'Residential architecture', 10),
  ('interior-finishes', 'Interior finishes', 11), ('outdoor-fabrication', 'Gates, metalwork & compounds', 12), ('gifts', 'Gifts & floristry', 13),
  ('occasion-design', 'Occasion graphic design', 14), ('brand-design', 'Brands, packaging & signage', 15), ('catering', 'Food & catering', 16),
  ('accessories', 'Beads, jewellery & footwear', 17), ('commercial-spaces', 'Commercial spaces', 18), ('experiences', 'Experiences & venues', 19),
  ('technology', 'Technology & AV setups', 20)
) AS v(id, name, position)
WHERE d.id = v.id AND d.name IS NULL;
UPDATE content_domains SET name = initcap(replace(id, '-', ' ')) WHERE name IS NULL;
UPDATE content_domains SET position = 100 WHERE position IS NULL;
ALTER TABLE content_domains ALTER COLUMN name SET NOT NULL;
ALTER TABLE content_domains ALTER COLUMN position SET NOT NULL;

-- Hair keeps v10's eight categories (M-105).
UPDATE content_domains SET style_categories = ARRAY['Braids','Natural','Cuts','Locs','Silk press','Colour','Wigs','Hair care']
WHERE id = 'hair' AND style_categories = '{}'::text[];

ALTER TABLE posts DROP CONSTRAINT IF EXISTS posts_style_category_check;
ALTER TABLE posts DROP CONSTRAINT IF EXISTS posts_style_category_length;
ALTER TABLE posts ADD CONSTRAINT posts_style_category_length CHECK (style_category IS NULL OR char_length(style_category) BETWEEN 1 AND 40);
