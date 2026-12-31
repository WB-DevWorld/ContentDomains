-- M-223: one "Ashaley Botwe, Accra". Our own list had it as "Ashale Botwe", and the import added
-- "Ashaley Botwe" and "Ashalebotwe" beside it, so posts and services of one neighbourhood were spread
-- over three places. The owner chose the spelling on 31 December 2026.
--
-- Our own place keeps its id, takes the right name and the other spellings as search words. Posts,
-- drafts, services, service areas, promotions, sponsorships and import records of the others move to it.
-- Each moved item is written down in place_moves. The counts before and after must agree, or nothing
-- is changed: an error here undoes the whole file. Where the others don't exist, only the name changes.
--
-- Undo, only by hand: for each row of place_moves with this reason, put from_place_id back on the item,
-- then set the other places to 'approved' with replaced_by_id empty.

-- First of all, wait for an import that is being compared or activated: it holds its run and then wants places,
-- so taking places before the run could end in a deadlock, or miss a run that becomes ready meanwhile.
SELECT 1 FROM place_import_runs WHERE status IN ('running','ready') FOR UPDATE;

-- What moved from one place to another. Ids only: no name, text or person.
CREATE TABLE IF NOT EXISTS place_moves (
  reason text NOT NULL,
  item text NOT NULL,
  item_id text NOT NULL,
  from_place_id uuid NOT NULL REFERENCES places(id),
  to_place_id uuid NOT NULL REFERENCES places(id),
  -- false: the item already had the kept place too, so the second mention was dropped.
  moved boolean NOT NULL DEFAULT true,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (reason, item, item_id, from_place_id)
);

DO $do$
DECLARE
  why constant text := 'M-223 Ashaley Botwe';
  spellings constant text[] := ARRAY['ashaley botwe','ashaleybotwe','ashale botwe','ashalebotwe'];
  kept places%ROWTYPE;
  others uuid[];
  everything uuid[];
  before_counts bigint[];
  after_counts bigint[];
BEGIN
  SELECT * INTO kept FROM places WHERE source='matlao-catalogue' AND source_id='GH/area/accra/ashale-botwe' FOR UPDATE;
  -- Staff may have merged it already: go on with the place that replaced it.
  FOR step IN 1..5 LOOP
    EXIT WHEN kept.id IS NULL OR kept.status <> 'merged' OR kept.replaced_by_id IS NULL;
    SELECT * INTO kept FROM places WHERE id=kept.replaced_by_id FOR UPDATE;
  END LOOP;
  IF kept.id IS NULL OR kept.status <> 'approved' THEN
    RAISE NOTICE 'Ashaley Botwe is not on this list of places. Nothing to do.';
    RETURN;
  END IF;
  -- Staff joined it to a place of another name: that is their word, and that place keeps its own name.
  IF split_part(kept.name_keys,'|',2) <> ALL(spellings) THEN
    RAISE NOTICE 'Staff joined Ashaley Botwe to %. Nothing to do.', kept.name;
    RETURN;
  END IF;

  -- An import that was compared with the old list would bring the other spellings back once activated.
  -- One that is still running, or waits and touches this neighbourhood, is dropped. Staff or the next
  -- week start a new one.
  UPDATE place_import_runs r SET status='discarded',decided_at=now() WHERE r.status='running'
    OR (r.status='ready' AND EXISTS (SELECT 1 FROM place_import_changes c LEFT JOIN places p ON p.id=c.place_id
      WHERE c.run_id=r.id AND (c.place_id=kept.id OR split_part(p.name_keys,'|',2)=ANY(spellings)
        OR replace(lower(c.data->>'name'),' ','') IN ('ashaleybotwe','ashalebotwe'))));

  -- The same neighbourhood under another spelling: in Greater Accra, and within about 8 km of it or one of
  -- the two GeoNames records that the CETECH open places list confirms as this neighbourhood (GH-AA-00259).
  SELECT coalesce(array_agg(id ORDER BY (split_part(name_keys,'|',2)='ashaley botwe') DESC, id), '{}') INTO others FROM (
    SELECT id, name_keys FROM places
    WHERE country_code='GH' AND status='approved' AND is_fine AND id<>kept.id
      AND split_part(name_keys,'|',2)=ANY(spellings)
      AND region_name='Greater Accra'
      AND (latitude IS NULL OR longitude IS NULL OR (abs(latitude-5.686)<0.072 AND abs(longitude+0.137)<0.072)
        OR id IN (SELECT place_id FROM place_sources WHERE source='geonames' AND source_id IN ('11103143','2304119')))
    FOR UPDATE) same;
  everything := others || kept.id;

  -- The places are locked, so nothing new can use them. Lock what uses them too: then the counts below can
  -- differ only through this file, whatever members do elsewhere meanwhile.
  PERFORM 1 FROM posts WHERE place_id=ANY(everything) FOR UPDATE;
  PERFORM 1 FROM content_offerings WHERE place_id=ANY(everything) FOR UPDATE;
  PERFORM 1 FROM offering_areas WHERE place_id=ANY(everything) FOR UPDATE;
  PERFORM 1 FROM promotion_campaigns WHERE place_id=ANY(everything) FOR UPDATE;
  PERFORM 1 FROM ad_sponsorships WHERE place_id=ANY(everything) FOR UPDATE;
  PERFORM 1 FROM place_sources WHERE place_id=ANY(everything) FOR UPDATE;

  before_counts := ARRAY[
    (SELECT count(*) FROM posts WHERE place_id=ANY(everything)),
    (SELECT count(*) FROM content_offerings WHERE place_id=ANY(everything)),
    (SELECT count(DISTINCT offering_id) FROM offering_areas WHERE place_id=ANY(everything)),
    (SELECT count(*) FROM promotion_campaigns WHERE place_id=ANY(everything)),
    (SELECT count(*) FROM ad_sponsorships WHERE place_id=ANY(everything)),
    (SELECT count(*) FROM place_sources WHERE place_id=ANY(everything))];

  INSERT INTO place_moves(reason,item,item_id,from_place_id,to_place_id)
    SELECT why,'post',id::text,place_id,kept.id FROM posts WHERE place_id=ANY(others)
    UNION ALL SELECT why,'draft',generation::text,place_id,kept.id FROM post_drafts WHERE place_id=ANY(others)
    UNION ALL SELECT why,'offering',id::text,place_id,kept.id FROM content_offerings WHERE place_id=ANY(others)
    UNION ALL SELECT why,'promotion',id::text,place_id,kept.id FROM promotion_campaigns WHERE place_id=ANY(others)
    UNION ALL SELECT why,'sponsorship',id::text,place_id,kept.id FROM ad_sponsorships WHERE place_id=ANY(others)
    UNION ALL SELECT why,'import record',source || ' ' || source_id,place_id,kept.id FROM place_sources WHERE place_id=ANY(others)
    UNION ALL SELECT why,'part of it',id::text,parent_id,kept.id FROM places WHERE parent_id=ANY(others) AND id<>ALL(everything);
  -- A service may name several of the spellings: one row stays, the rest are written down as dropped.
  INSERT INTO place_moves(reason,item,item_id,from_place_id,to_place_id,moved)
    SELECT why,'service area',a.offering_id::text,a.place_id,kept.id,
      NOT EXISTS (SELECT 1 FROM offering_areas b WHERE b.offering_id=a.offering_id AND b.place_id=kept.id)
      AND a.place_id=(SELECT min(b.place_id::text)::uuid FROM offering_areas b WHERE b.offering_id=a.offering_id AND b.place_id=ANY(others))
    FROM offering_areas a WHERE a.place_id=ANY(others);

  -- lock-ok: the few rows of one neighbourhood, found by id
  UPDATE posts SET place_id=kept.id WHERE place_id=ANY(others);
  UPDATE post_drafts SET place_id=kept.id WHERE place_id=ANY(others);
  UPDATE content_offerings SET place_id=kept.id WHERE place_id=ANY(others);
  UPDATE promotion_campaigns SET place_id=kept.id WHERE place_id=ANY(others);
  UPDATE ad_sponsorships SET place_id=kept.id WHERE place_id=ANY(others);
  UPDATE place_sources SET place_id=kept.id,updated_at=now() WHERE place_id=ANY(others);
  UPDATE places SET parent_id=kept.id WHERE parent_id=ANY(others) AND id<>ALL(everything);
  UPDATE places SET parent_name='Ashaley Botwe',updated_at=now() WHERE country_code='GH' AND coalesce(region_name,'Greater Accra')='Greater Accra'
    AND replace(lower(parent_name),' ','') IN ('ashaleybotwe','ashalebotwe') AND parent_name<>'Ashaley Botwe';
  INSERT INTO offering_areas(offering_id,place_id) SELECT DISTINCT offering_id,kept.id FROM offering_areas WHERE place_id=ANY(others) ON CONFLICT DO NOTHING;
  DELETE FROM offering_areas WHERE place_id=ANY(others);

  -- The right name first, then the other spellings and what the merged places were also called. Eight at most, as in the import.
  UPDATE places p SET name='Ashaley Botwe',
    aliases=ARRAY(SELECT word FROM (
      SELECT DISTINCT ON (lower(word)) word, rank FROM (
        SELECT word, n AS rank FROM unnest(ARRAY['Ashale Botwe','Ashalebotwe','Ashaleybotwe','Ashale']) WITH ORDINALITY AS known(word,n)
        UNION ALL SELECT o.name, 5 FROM places o WHERE o.id=ANY(others)
        UNION ALL SELECT word, 10 FROM unnest(p.aliases) AS word
        UNION ALL SELECT word, 20 FROM places o, unnest(o.aliases) AS word WHERE o.id=ANY(others)) named
      WHERE lower(word)<>'ashaley botwe' ORDER BY lower(word), rank) once ORDER BY rank, word LIMIT 8),
    latitude=coalesce(p.latitude,at.latitude), longitude=coalesce(p.longitude,at.longitude), population=coalesce(p.population,at.population),
    -- Rolling back an earlier import would put the old name back, unless staff's word holds. Without a
    -- position yet, the place stays open so that the first import can give it one.
    staff_locked=p.staff_locked OR coalesce(p.latitude,at.latitude) IS NOT NULL,
    updated_at=now()
  FROM (SELECT max(latitude) AS latitude,max(longitude) AS longitude,max(population) AS population FROM (
    SELECT latitude,longitude,population FROM places WHERE id=ANY(others) AND latitude IS NOT NULL AND longitude IS NOT NULL
    ORDER BY array_position(others,id) LIMIT 1) first) at
  WHERE p.id=kept.id;
  UPDATE places SET status='merged',replaced_by_id=kept.id,updated_at=now() WHERE id=ANY(others);
  -- What was joined to one of them earlier follows.
  UPDATE places SET replaced_by_id=kept.id,updated_at=now() WHERE replaced_by_id=ANY(others) AND id<>kept.id;

  after_counts := ARRAY[
    (SELECT count(*) FROM posts WHERE place_id=kept.id),
    (SELECT count(*) FROM content_offerings WHERE place_id=kept.id),
    (SELECT count(*) FROM offering_areas WHERE place_id=kept.id),
    (SELECT count(*) FROM promotion_campaigns WHERE place_id=kept.id),
    (SELECT count(*) FROM ad_sponsorships WHERE place_id=kept.id),
    (SELECT count(*) FROM place_sources WHERE place_id=kept.id)];
  IF before_counts IS DISTINCT FROM after_counts THEN
    RAISE EXCEPTION 'Ashaley Botwe: the totals differ, before % and after %. Nothing was changed.', before_counts, after_counts;
  END IF;
  RAISE NOTICE 'Ashaley Botwe: % other spellings joined. Posts, offers, service areas, promotions, sponsorships, import records: % before and % after.',
    cardinality(others), before_counts, after_counts;
END $do$;
