-- Matlao Ads (M-132, 21 December 2026). Additive only.
-- Promote grows into Matlao Ads (M-125): sponsor spots on the Rankings, hub and category
-- pages, sold by chosen days, exclusive or shared; targeting by interest, Rankings tab and
-- hour; frequency caps; floor prices per page and season; bidding switched on per spot;
-- native placements; and reach estimates from the people who really open each page.
-- Every number is admin-set (commercial_settings key 'ads' and the ad_spots rows).
-- Everything is prepaid (owner, 14 December 2026): sponsorships are paid from the Matlao
-- wallet before staff review them.
--
-- Money: prices are integer minor units (pesewas), per-view rates integer micro units
-- (GHS 0.025 = 25000), as in Promote (migration 0037).

INSERT INTO commercial_settings(key,value,updated_by) VALUES ('ads', '{
 "enabled":true,
 "exclusivePercent":200,
 "coSponsorPercent":60,
 "sellThroughPercent":120,
 "sellThroughAtPercent":67,
 "seasons":[
  {"name":"December festive season","from":"12-01","to":"12-31","percent":130},
  {"name":"Back to school (January)","from":"01-04","to":"01-15","percent":110},
  {"name":"Valentine’s week","from":"02-07","to":"02-14","percent":120},
  {"name":"Easter 2027","from":"03-22","to":"03-29","percent":120},
  {"name":"Back to school (September)","from":"09-01","to":"09-14","percent":110}],
 "minDays":1,
 "maxDays":366,
 "maxExtensions":2,
 "deliveryShortfallPercent":90,
 "defaultFrequencyCap":3,
 "trafficDays":28,
 "feedInlineEvery":6,
 "feedInlineSlots":3,
 "listEvery":6,
 "peopleSlots":2}'::jsonb, 'migration 0080')
ON CONFLICT (key) DO NOTHING;

-- The launch price (owner, 21 December 2026): GHS 0.025 a view, GHS 25 per 1,000. Applied
-- only where the M-058 placeholder (GHS 0.015) was never changed. basePriceApproved is left
-- as it is: switching on real checkout stays the owner's step in Admin › Promotions.
UPDATE commercial_settings SET value = jsonb_set(value, '{baseImpressionMicros}', '25000'::jsonb)
WHERE key='promotion' AND (value->>'baseImpressionMicros') = '15000';

-- Promote campaigns: interest and hour targeting, a weekly frequency cap and where they show.
--   interests      style categories (posts.style_category); empty = everyone
--   hours          hours of the day in Ghana time (GMT) the campaign may show; empty = all day
--   frequency_cap  counted impressions per viewer in 7 days (one a day at most, as before)
--   placements     search (Explore), feed (column and between posts), people (directories,
--                  own posts only: the creator's card is shown)
ALTER TABLE promotion_campaigns ADD COLUMN IF NOT EXISTS interests text[] NOT NULL DEFAULT '{}';
ALTER TABLE promotion_campaigns ADD COLUMN IF NOT EXISTS hours smallint[] NOT NULL DEFAULT '{}';
ALTER TABLE promotion_campaigns ADD COLUMN IF NOT EXISTS frequency_cap integer NOT NULL DEFAULT 7 CHECK (frequency_cap BETWEEN 1 AND 7);
ALTER TABLE promotion_campaigns ADD COLUMN IF NOT EXISTS placements text[] NOT NULL DEFAULT '{search,feed}'
  CHECK (placements <@ ARRAY['search','feed','people']::text[] AND cardinality(placements) >= 1);
CREATE INDEX IF NOT EXISTS promotion_impressions_viewer_week ON promotion_impressions(campaign_id, viewer_key, day);

-- Sponsor spots: one row per page that can carry a "Presented by" band. Staff add, price
-- and switch them. A sponsor sits beside a list, never in it (Rankings integrity rules).
CREATE TABLE IF NOT EXISTS ad_spots (
  key text PRIMARY KEY CHECK (key ~ '^[a-z]+(:[a-z0-9-]+)?$'),
  page text NOT NULL CHECK (page IN ('rankings','hub','category')),
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 80),
  max_sponsors integer NOT NULL DEFAULT 3 CHECK (max_sponsors BETWEEN 1 AND 3),
  floor_micros bigint NOT NULL CHECK (floor_micros > 0),
  bidding_enabled boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  fallback_daily_views integer NOT NULL DEFAULT 200 CHECK (fallback_daily_views >= 0),
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Floors start at 1.5 times the Promote launch price (GHS 0.0375 a view, GHS 37.50 per 1,000).
INSERT INTO ad_spots(key,page,label,floor_micros,updated_by) VALUES
  ('rankings','rankings','Rankings page',37500,'migration 0080'),
  ('hub:hair','hub','Hair hub (Explore)',37500,'migration 0080'),
  ('category:braids','category','Braids',37500,'migration 0080'),
  ('category:natural','category','Natural',37500,'migration 0080'),
  ('category:cuts','category','Cuts',37500,'migration 0080'),
  ('category:locs','category','Locs',37500,'migration 0080'),
  ('category:silk-press','category','Silk press',37500,'migration 0080'),
  ('category:colour','category','Colour',37500,'migration 0080'),
  ('category:wigs','category','Wigs',37500,'migration 0080'),
  ('category:hair-care','category','Hair care',37500,'migration 0080')
ON CONFLICT (key) DO NOTHING;

-- A sponsorship: a spot booked for chosen days.
--   mode      exclusive (the only sponsor, at exclusivePercent), co (up to the spot's
--             max_sponsors names together) or sov (share of voice: share_percent of views)
--   pricing   guaranteed (views reserved at a fixed price, paid up front; a shortfall extends
--             the run) or best_effort (a prepaid budget spent per view by second-price bids
--             above the floor; only on spots with bidding on; unspent budget returns to the wallet)
CREATE TABLE IF NOT EXISTS ad_sponsorships (
  id uuid PRIMARY KEY,
  spot_key text NOT NULL REFERENCES ad_spots(key),
  payer_account_id uuid NOT NULL REFERENCES accounts(id),
  payer_identity_id uuid NOT NULL REFERENCES identities(id),
  sponsor_name text NOT NULL CHECK (length(sponsor_name) BETWEEN 1 AND 60),
  headline text NOT NULL DEFAULT '' CHECK (length(headline) <= 90),
  link_post_id uuid REFERENCES posts(id),
  country char(2) NOT NULL,
  place_id uuid REFERENCES places(id),
  audience_tab text NOT NULL DEFAULT 'everyone' CHECK (audience_tab IN ('everyone','female','male')),
  interests text[] NOT NULL DEFAULT '{}',
  hours smallint[] NOT NULL DEFAULT '{}',
  days date[] NOT NULL CHECK (cardinality(days) >= 1),
  mode text NOT NULL CHECK (mode IN ('exclusive','co','sov')),
  share_percent integer NOT NULL DEFAULT 100 CHECK (share_percent BETWEEN 1 AND 100),
  frequency_cap integer NOT NULL DEFAULT 3 CHECK (frequency_cap BETWEEN 1 AND 20),
  pricing text NOT NULL CHECK (pricing IN ('guaranteed','best_effort')),
  rate_micros bigint NOT NULL CHECK (rate_micros > 0),
  forecast_views integer NOT NULL CHECK (forecast_views >= 0),
  price_minor bigint NOT NULL CHECK (price_minor > 0),
  currency char(3) NOT NULL,
  quote jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL CHECK (status IN ('draft','in_review','active','ended','settled','declined','cancelled','suspended')),
  simulated boolean NOT NULL DEFAULT false,
  paid_at timestamptz,
  reviewed_by uuid REFERENCES identities(id),
  reviewed_at timestamptz,
  decision_reason text,
  extensions_used integer NOT NULL DEFAULT 0,
  delivered_views integer,
  spent_micros bigint,
  credited_minor bigint,
  settled_at timestamptz,
  note text,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ad_sponsorships_spot ON ad_sponsorships(spot_key, status);
CREATE INDEX IF NOT EXISTS ad_sponsorships_payer ON ad_sponsorships(payer_account_id, created_at DESC);

-- One row per counted sponsor view (the serve id from the signed token is the key, so a
-- replay cannot count twice). charge_micros is the second price for best-effort views and
-- the booked rate for guaranteed ones.
CREATE TABLE IF NOT EXISTS ad_sponsor_views (
  id uuid PRIMARY KEY,
  sponsorship_id uuid NOT NULL REFERENCES ad_sponsorships(id),
  viewer_key text NOT NULL,
  viewer_account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  day date NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  charge_micros bigint NOT NULL CHECK (charge_micros >= 0),
  clicked_at timestamptz
);
CREATE INDEX IF NOT EXISTS ad_sponsor_views_viewer ON ad_sponsor_views(sponsorship_id, viewer_key, day);
CREATE INDEX IF NOT EXISTS ad_sponsor_views_day ON ad_sponsor_views(sponsorship_id, day);

-- Real page traffic for reach estimates: one row per viewer, page, slice and hour, with how
-- many times they opened it. Signed-out visitors count (a keyed hash of address and browser,
-- as Promote's viewer key), so estimates describe the site's real visitors, not account
-- totals. Staff and curated accounts are left out. Kept 35 days; estimates read the last
-- trafficDays (28).
CREATE TABLE IF NOT EXISTS ad_traffic (
  day date NOT NULL,
  hour smallint NOT NULL CHECK (hour BETWEEN 0 AND 23),
  surface text NOT NULL CHECK (surface IN ('feed','explore','rankings','hub','category','people')),
  scope text NOT NULL DEFAULT '',
  country text NOT NULL DEFAULT '',
  area text NOT NULL DEFAULT '',
  tab text NOT NULL DEFAULT 'everyone',
  viewer_key text NOT NULL,
  signed_in boolean NOT NULL,
  views integer NOT NULL DEFAULT 1,
  PRIMARY KEY (day, surface, scope, country, area, tab, hour, viewer_key)
);
CREATE INDEX IF NOT EXISTS ad_traffic_surface ON ad_traffic(surface, scope, day);
