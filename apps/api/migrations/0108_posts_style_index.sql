-- M-146: Feed and Explore filter public posts by style, newest first. Without this a style
-- few posts carry reads every public post. Posts with no style stay out, so it is small.
CREATE INDEX posts_public_style ON posts (style_category, published_at DESC NULLS LAST, id DESC)
  WHERE status='published' AND visibility='public' AND style_category IS NOT NULL;
