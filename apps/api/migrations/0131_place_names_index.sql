-- M-171: Explore reads a place by any of its names, whole and without accents ("lome" is Lomé),
-- in every country. The expression must stay identical to the one in content/search-places.ts.
CREATE INDEX IF NOT EXISTS places_whole_names ON places
  USING gin (string_to_array(btrim(name_keys, '|'), '|')) WHERE status = 'approved';
