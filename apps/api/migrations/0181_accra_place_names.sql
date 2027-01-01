-- M-223, third part: the names of eighteen Accra places, as the owner answered them on 31 December 2026.
-- The import had them as parts of "Medina Estates", its name for Madina, some beside a place Matlao
-- already had and some misspelt.
--
-- Each confirmed place becomes one of Matlao's own, in Accra, with a position and its other spellings as
-- search words. The imported copy joins it: posts, drafts, services, service areas, promotions, sponsorships
-- and import records move, and each move is written down in place_moves. The counts before and after must
-- agree, or nothing is changed: an error here undoes the whole file. Where there is no imported copy, the
-- places are added, so that a first import recognises them instead of bringing the wrong names.
-- "Industrial Area" (a mapping mistake) can't be chosen any more, unless something already uses it.
--
-- Undo, only by hand: for each row of place_moves with this reason, put from_place_id back on the item,
-- then set those places to 'approved' with replaced_by_id empty.

-- First of all, wait for an import that is being compared or activated (as in 0172).
SELECT 1 FROM place_import_runs WHERE status IN ('running','ready') FOR UPDATE;

DO $do$
DECLARE
  why constant text := 'M-223 Accra names';
  -- The owner's answers. id and slug as apps/api/scripts/build-places-seed.mjs gives them; geonames: the imported
  -- record. Positions: the CETECH open places list (ODbL 1.0). 1 to 5 are on Matlao's list since 0055.
  -- 8 is not "Paraku Estate", a different place further north. 12 is the Okoman beside Dome and Kisseman; the
  -- other Okoman, in Ga South about 28 km west, stays as it is.
  answers constant jsonb := '[
    {"n":1,"id":"8c0ba324-e56d-567a-ae89-f5d53b079c0a","slug":"adjiringanor","name":"Adjiringanor","aliases":["Adjirigannor","Adjiriganor","Ajiringano"],"geonames":"2305280","latitude":5.645786,"longitude":-0.134029},
    {"n":2,"id":"8859cc34-1061-5aa2-815d-dc9f4ee85caf","slug":"dome","name":"Dome","aliases":[],"geonames":"2301639","latitude":5.655423,"longitude":-0.232884},
    {"n":3,"id":"89495188-0fa0-5a5d-954b-f8a00402ed5f","slug":"east-legon","name":"East Legon","aliases":["East Legon Residential Area"],"geonames":"8541925","latitude":5.63548,"longitude":-0.161716},
    {"n":4,"id":"1e6f9e21-d447-558b-ab47-8c894321749b","slug":"bawaleshie","name":"La Bawaleshie","aliases":["Bawaleshie","La Bawalshie","Bawaleshi"],"geonames":"2303306","latitude":5.642932,"longitude":-0.165361},
    {"n":5,"id":"c471093b-f538-54b5-a26e-ec7bc78d7f0a","slug":"west-legon","name":"West Legon","aliases":["West Legon Residential"],"geonames":"8541924","latitude":5.650963,"longitude":-0.210203},
    {"n":6,"id":"86448059-f1ba-535a-abff-50e820e0c272","slug":"mempeasem","name":"Mempeasem","aliases":["Mepeasm","Mpehuasem"],"geonames":"2297863","latitude":5.649442,"longitude":-0.163829},
    {"n":7,"id":"b48dc42a-304e-56fd-8d92-fd768cef359c","slug":"north-dzorwulu","name":"North Dzorwulu","aliases":["North Dzorwulu Residential Area","North Dzorwolu"],"geonames":"8456985","latitude":5.619851,"longitude":-0.195065},
    {"n":8,"id":"fbc6f208-6192-5e92-b893-107d5c45ba26","slug":"parakuo-estate","name":"Parakuo Estate","aliases":["Parakuo Estates"],"geonames":"8456986","latitude":5.640634,"longitude":-0.227477},
    {"n":9,"id":"0f18c6d6-8354-5446-a6f7-0d7380436287","slug":"okpoi-gonno","name":"Okpoi Gonno","aliases":[],"geonames":"11239674","latitude":5.62737,"longitude":-0.108607},
    {"n":10,"id":"5779c026-fe8e-582c-a8c0-47dd89859a05","slug":"otinshi","name":"Otinshi","aliases":[],"geonames":"2296240","latitude":5.65,"longitude":-0.13333},
    {"n":11,"id":"77d892ab-f730-5fa4-ad16-28e5dedf9c8b","slug":"ayido","name":"Ayido","aliases":[],"geonames":"2303580","latitude":5.63333,"longitude":-0.2},
    {"n":12,"id":"b757d695-021b-5325-8d06-fb0ddc22821c","slug":"oko","name":"Oko","aliases":["Okoman"],"geonames":"2296374","latitude":5.64047,"longitude":-0.214832},
    {"n":13,"id":"644401c5-09d0-53ff-80b2-4b4b716d087e","slug":"tesa","name":"Tesa","aliases":[],"geonames":"2294668","latitude":5.63821,"longitude":-0.139931},
    {"n":14,"id":"33d733b8-c213-569e-bd3e-0e8ed4f52e90","slug":"anumle","name":"Anumle","aliases":["Anunmle"],"geonames":"2304495","latitude":5.64089,"longitude":-0.21749},
    {"n":15,"id":"bbebdb37-da6f-5b8a-b68c-dae84b7eab2f","slug":"nkwantanang","name":"Nkwantanang","aliases":["Gwantenang"],"geonames":"2297208","latitude":5.68333,"longitude":-0.16667},
    {"n":16,"id":"4caaf537-4cd5-5acb-879b-3f15dd968595","slug":"north-legon","name":"North Legon","aliases":[],"geonames":"10281466","latitude":5.670448,"longitude":-0.181634},
    {"n":17,"id":"146ef73b-3538-55d5-82e8-71ae00c15f06","slug":"papao","name":"Papao","aliases":[],"geonames":"2296102","latitude":5.664341,"longitude":-0.201434}
  ]';
  accra uuid;
  answer record;
  kept places%ROWTYPE;
  wrong places%ROWTYPE;
  spellings text[];
  every_spelling text[] := ARRAY['industrial area'];
  others uuid[];
  everything uuid[];
  before_counts bigint[];
  after_counts bigint[];
  joined int := 0;
  added int := 0;
BEGIN
  SELECT id INTO accra FROM places WHERE source='matlao-catalogue' AND source_id='GH/city/accra';
  IF accra IS NULL THEN
    RAISE NOTICE 'Accra is not on this list of places. Nothing to do.';
    RETURN;
  END IF;

  SELECT every_spelling || array_agg(lower(word)) INTO every_spelling FROM jsonb_to_recordset(answers) AS a(n int, id uuid, slug text, name text, aliases text[], geonames text, latitude float8, longitude float8),
    unnest(array_prepend(a.name, a.aliases)) AS word;
  -- All at once and in one order, so that two sessions cannot wait for each other.
  PERFORM 1 FROM places WHERE country_code='GH' AND split_part(name_keys,'|',2)=ANY(every_spelling) ORDER BY id FOR UPDATE;

  -- An import compared with the old list would bring the old names back once activated. One that is still
  -- running, or waits and touches these places, is dropped. Staff or the next week start a new one.
  UPDATE place_import_runs r SET status='discarded',decided_at=now() WHERE r.status='running'
    OR (r.status='ready' AND EXISTS (SELECT 1 FROM place_import_changes c LEFT JOIN places p ON p.id=c.place_id
      WHERE c.run_id=r.id AND ((p.country_code='GH' AND split_part(p.name_keys,'|',2)=ANY(every_spelling))
        OR (c.data->>'country'='GH' AND lower(c.data->>'name')=ANY(every_spelling)))));

  FOR answer IN SELECT * FROM jsonb_to_recordset(answers) AS a(n int, id uuid, slug text, name text, aliases text[], geonames text, latitude float8, longitude float8) ORDER BY n LOOP
    spellings := ARRAY(SELECT lower(word) FROM unnest(array_prepend(answer.name, answer.aliases)) AS word);
    -- Staff gave the imported record another name: that is their word, so no second place is put beside it.
    IF EXISTS (SELECT 1 FROM place_sources s JOIN places p ON p.id=s.place_id WHERE s.source='geonames' AND s.source_id=answer.geonames
        AND p.status='approved' AND split_part(p.name_keys,'|',2)<>ALL(spellings)) THEN
      RAISE NOTICE '%: staff gave this place another name. Left as it is.', answer.name;
      CONTINUE;
    END IF;
    -- Matlao's own five (1 to 5) exist since 0055; the others are new.
    IF answer.n > 5 THEN
      INSERT INTO places(id,name,aliases,parent_name,region_name,country_code,kind,is_fine,status,parent_id,source,source_id,source_license,source_version)
        VALUES(answer.id,answer.name,answer.aliases,'Accra','Greater Accra','GH','neighbourhood',true,'approved',accra,'matlao-catalogue','GH/area/accra/'||answer.slug,
          'Matlao reviewed list; position: ODbL 1.0, CETECH open places, © OpenStreetMap contributors','2026-12-31')
        ON CONFLICT DO NOTHING;
      IF FOUND THEN added := added + 1; END IF;
    END IF;
    SELECT * INTO kept FROM places WHERE source='matlao-catalogue' AND source_id='GH/area/accra/'||answer.slug FOR UPDATE;
    -- Staff may have joined it to another place already: go on with that one.
    FOR step IN 1..5 LOOP
      EXIT WHEN kept.id IS NULL OR kept.status <> 'merged' OR kept.replaced_by_id IS NULL;
      SELECT * INTO kept FROM places WHERE id=kept.replaced_by_id FOR UPDATE;
    END LOOP;
    IF kept.id IS NULL OR kept.status <> 'approved' OR split_part(kept.name_keys,'|',2) <> ALL(spellings) THEN
      RAISE NOTICE '%: not on this list, or joined by staff to another place. Left as it is.', answer.name;
      CONTINUE;
    END IF;

    -- An earlier import may have matched it to a namesake: Matlao's Dome took the position and records of the Dome
    -- near Amasaman, 16 km west. Let those records go, written down; the next import gives them their own place.
    IF abs(kept.latitude-answer.latitude)>=0.03 OR abs(kept.longitude-answer.longitude)>=0.03 THEN
      INSERT INTO place_moves(reason,item,item_id,from_place_id,to_place_id,moved)
        SELECT why,'import record let go',source || ' ' || source_id,kept.id,kept.id,false FROM place_sources
        WHERE place_id=kept.id AND source<>'matlao-catalogue' AND NOT (source='geonames' AND source_id=answer.geonames) ON CONFLICT DO NOTHING;
      DELETE FROM place_sources WHERE place_id=kept.id AND source<>'matlao-catalogue' AND NOT (source='geonames' AND source_id=answer.geonames);
      RAISE NOTICE '%: the position belonged to another place of that name. Corrected.', answer.name;
    END IF;

    -- The same place: the imported record itself, a copy within about 3 km, or one without a position that has
    -- exactly this name in Accra. So neither the Okoman in Ga South nor a Dome further west is joined.
    SELECT coalesce(array_agg(id ORDER BY id), '{}') INTO others FROM (
      SELECT p.id FROM places p
      WHERE p.country_code='GH' AND p.status='approved' AND p.is_fine AND p.id<>kept.id AND split_part(p.name_keys,'|',2)=ANY(spellings)
        AND (p.id IN (SELECT place_id FROM place_sources WHERE source='geonames' AND source_id=answer.geonames)
          OR (coalesce(p.region_name,'Greater Accra')='Greater Accra' AND abs(p.latitude-answer.latitude)<0.03 AND abs(p.longitude-answer.longitude)<0.03)
          OR (coalesce(p.region_name,'Greater Accra')='Greater Accra' AND (p.latitude IS NULL OR p.longitude IS NULL) AND split_part(p.name_keys,'|',2)=lower(answer.name)
            AND lower(btrim(split_part(p.parent_name,',',1))) IN ('accra','madina','medina estates')))
      FOR UPDATE) same;
    everything := others || kept.id;

    -- The places are locked, so nothing new can use them. Lock what uses them too, so the counts can differ only through this file.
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
    -- A service may name several of them: one row stays, the rest are written down as dropped.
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
    UPDATE places SET parent_name=answer.name,updated_at=now() WHERE parent_id=kept.id AND parent_name<>answer.name AND lower(parent_name)=ANY(spellings);
    INSERT INTO offering_areas(offering_id,place_id) SELECT DISTINCT offering_id,kept.id FROM offering_areas WHERE place_id=ANY(others) ON CONFLICT DO NOTHING;
    DELETE FROM offering_areas WHERE place_id=ANY(others);

    -- The confirmed name, then the other spellings and what the joined places were also called; eight at most, as in the import.
    UPDATE places p SET name=answer.name, parent_name='Accra', parent_id=accra, region_name='Greater Accra',
      aliases=ARRAY(SELECT word FROM (
        SELECT DISTINCT ON (lower(word)) word, rank FROM (
          SELECT word, n AS rank FROM unnest(answer.aliases) WITH ORDINALITY AS known(word,n)
          UNION ALL SELECT word, 10 FROM unnest(p.aliases) AS word
          UNION ALL SELECT o.name, 15 FROM places o WHERE o.id=ANY(others)
          UNION ALL SELECT word, 20 FROM places o, unnest(o.aliases) AS word WHERE o.id=ANY(others)) named
        WHERE lower(word)<>lower(answer.name) ORDER BY lower(word), rank) once ORDER BY rank, word LIMIT 8),
      latitude=answer.latitude, longitude=answer.longitude,
      -- The owner's word: neither an import nor rolling one back changes it.
      staff_locked=true, updated_at=now()
    WHERE p.id=kept.id;
    UPDATE places SET status='merged',replaced_by_id=kept.id,updated_at=now() WHERE id=ANY(others);
    UPDATE places SET replaced_by_id=kept.id,updated_at=now() WHERE replaced_by_id=ANY(others) AND id<>kept.id;

    after_counts := ARRAY[
      (SELECT count(*) FROM posts WHERE place_id=kept.id),
      (SELECT count(*) FROM content_offerings WHERE place_id=kept.id),
      (SELECT count(*) FROM offering_areas WHERE place_id=kept.id),
      (SELECT count(*) FROM promotion_campaigns WHERE place_id=kept.id),
      (SELECT count(*) FROM ad_sponsorships WHERE place_id=kept.id),
      (SELECT count(*) FROM place_sources WHERE place_id=kept.id)];
    IF before_counts IS DISTINCT FROM after_counts THEN
      RAISE EXCEPTION '%: the totals differ, before % and after %. Nothing was changed.', answer.name, before_counts, after_counts;
    END IF;
    joined := joined + cardinality(others);
  END LOOP;

  -- "Industrial Area" near East Legon Hills. North, South and Tema Industrial Area are other places and stay.
  SELECT p.* INTO wrong FROM places p JOIN place_sources s ON s.place_id=p.id AND s.source='geonames' AND s.source_id='8456993' FOR UPDATE OF p;
  IF wrong.id IS NULL THEN
    -- Not imported here yet: remember the answer, so that an import does not add it.
    INSERT INTO places(id,name,parent_name,region_name,country_code,kind,is_fine,status,parent_id,source,source_id,source_license,source_version,latitude,longitude,staff_locked)
      VALUES('a3412efa-74db-5be3-a6d3-6196c54fad24','Industrial Area','Accra','Greater Accra','GH','neighbourhood',true,'retired',accra,'matlao-catalogue','GH/area/accra/industrial-area',
        'Matlao reviewed list; position: ODbL 1.0, CETECH open places, © OpenStreetMap contributors','2026-12-31',5.63935,-0.12423,true)
      ON CONFLICT DO NOTHING;
  ELSIF wrong.status='approved' AND split_part(wrong.name_keys,'|',2)='industrial area' THEN
    IF EXISTS (SELECT 1 FROM posts WHERE place_id=wrong.id) OR EXISTS (SELECT 1 FROM post_drafts WHERE place_id=wrong.id)
      OR EXISTS (SELECT 1 FROM content_offerings WHERE place_id=wrong.id) OR EXISTS (SELECT 1 FROM offering_areas WHERE place_id=wrong.id)
      OR EXISTS (SELECT 1 FROM promotion_campaigns WHERE place_id=wrong.id) OR EXISTS (SELECT 1 FROM ad_sponsorships WHERE place_id=wrong.id) THEN
      UPDATE places SET parent_name='Accra',parent_id=accra,staff_locked=true,updated_at=now() WHERE id=wrong.id;
      RAISE NOTICE 'Industrial Area is in use, so it stays until staff have moved what uses it.';
    ELSE
      UPDATE places SET status='retired',parent_name='Accra',parent_id=accra,staff_locked=true,updated_at=now() WHERE id=wrong.id;
      RAISE NOTICE 'Industrial Area was not in use and can no longer be chosen.';
    END IF;
  END IF;

  RAISE NOTICE 'Accra names: % places added to Matlao''s own list, % imported copies joined, % moves written down, % places still shown under "Medina Estates".',
    added, joined, (SELECT count(*) FROM place_moves WHERE reason=why), (SELECT count(*) FROM places WHERE country_code='GH' AND status='approved' AND parent_name='Medina Estates');
END $do$;
