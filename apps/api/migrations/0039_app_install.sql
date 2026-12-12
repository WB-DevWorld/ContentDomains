-- App install (M-060, 12 December 2026). Admin switches for the install offer, and an
-- anonymous daily tally of install steps. The tally holds no account, device or address:
-- only the day, the step, the browser route and the place in the app, with a count.
INSERT INTO commercial_settings(key,value) VALUES ('install', '{
  "bar": true,
  "moments": true,
  "menu": true,
  "phoneCode": true,
  "hideDays": 7
}'::jsonb) ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS install_counts (
  day date NOT NULL,
  event text NOT NULL CHECK (event IN ('shown','tapped','accepted','declined','hidden','installed','launched','guide','phone_code')),
  route text NOT NULL CHECK (route ~ '^[a-z-]{2,20}$'),
  place text NOT NULL CHECK (place IN ('bar','moment','menu','guide','app')),
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (day, event, route, place)
);
