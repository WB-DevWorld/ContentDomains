-- M-168: Explore also finds services, by their words, their seller and where they are offered.
-- The words expression must stay identical to SERVICE_SEARCH_DOCUMENT in content.service.ts.
CREATE INDEX IF NOT EXISTS offerings_service_words ON content_offerings
  USING gin (to_tsvector('simple'::regconfig, name || ' ' || description)) WHERE kind = 'service' AND status = 'active';
CREATE INDEX IF NOT EXISTS offerings_service_place ON content_offerings(place_id) WHERE kind = 'service' AND status = 'active';
CREATE INDEX IF NOT EXISTS offering_areas_place ON offering_areas(place_id);
