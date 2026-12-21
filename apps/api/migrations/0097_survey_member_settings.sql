-- Quick questions: each member's settings and weekly limit, and the starting question bank
-- (M-134, 21 December 2026). Additive only.
--   survey_prompted_at      when the member last answered or skipped a question; no new
--                           question for 7 days after it (at most one a week, owner)
--   survey_opt_out          the member turned quick questions off
--   survey_sensitive_opt_in the member agreed to sensitive questions too (off by default)
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS survey_prompted_at timestamptz;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS survey_opt_out boolean NOT NULL DEFAULT false;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS survey_sensitive_opt_in boolean NOT NULL DEFAULT false;

-- The starting bank, from the monetisation doc's examples. Staff can edit, add or switch off
-- any of them in Admin > Questions. 'data' and 'after_booking' wait for the Data &
-- Intelligence page and bookings, so their questions start switched off.
INSERT INTO survey_questions(id,prompt,choices,placements,audience,topic,active,sort) VALUES
 ('9a5e0b1e-0001-4b34-9d1a-5e0b1e000001','Which insight would help your work most?',
  '[{"key":"viewers","label":"Who views my posts"},{"key":"areas","label":"Where my clients are"},{"key":"trends","label":"Styles trending near me"},{"key":"prices","label":"What others charge"},{"key":"none","label":"None of these"}]',
  '{plans}','members','insights_interest',true,10),
 ('9a5e0b1e-0002-4b34-9d1a-5e0b1e000002','What would you pay a month for deeper insights?',
  '[{"key":"zero","label":"Nothing"},{"key":"under_20","label":"Under GHS 20"},{"key":"from_20","label":"GHS 20 to 50"},{"key":"from_50","label":"GHS 50 to 100"},{"key":"over_100","label":"Over GHS 100"}]',
  '{plans,business}','members','insights_price',true,20),
 ('9a5e0b1e-0003-4b34-9d1a-5e0b1e000003','What do you most want from promoting a post?',
  '[{"key":"enquiries","label":"More enquiries"},{"key":"followers","label":"More followers"},{"key":"bookings","label":"Bookings"},{"key":"sales","label":"Product sales"},{"key":"brand","label":"Get my name known"}]',
  '{promote}','members','promote_goal',true,10),
 ('9a5e0b1e-0004-4b34-9d1a-5e0b1e000004','What do you most need to know about Ghana’s hair and beauty market?',
  '[{"key":"trends","label":"Trending styles"},{"key":"prices","label":"Prices and spend"},{"key":"brands","label":"Brand and product use"},{"key":"areas","label":"Where demand is growing"},{"key":"people","label":"Who the customers are"}]',
  '{data}','everyone','market_need',false,10),
 ('9a5e0b1e-0005-4b34-9d1a-5e0b1e000005','Which best describes your work?',
  '[{"key":"marketer","label":"Marketing or agency"},{"key":"brand","label":"A hair or beauty brand"},{"key":"research","label":"Research"},{"key":"investor","label":"Investing"},{"key":"retail","label":"Retail or distribution"},{"key":"other","label":"Something else"}]',
  '{data}','everyone','buyer_role',false,20),
 ('9a5e0b1e-0006-4b34-9d1a-5e0b1e000006','How much did this style cost?',
  '[{"key":"diy","label":"I did it myself"},{"key":"under_100","label":"Under GHS 100"},{"key":"from_100","label":"GHS 100 to 300"},{"key":"from_300","label":"GHS 300 to 600"},{"key":"from_600","label":"GHS 600 to 1,000"},{"key":"over_1000","label":"Over GHS 1,000"}]',
  '{after_post}','members','style_cost',true,10),
 ('9a5e0b1e-0007-4b34-9d1a-5e0b1e000007','What will you try next?',
  '[{"key":"braids","label":"Braids"},{"key":"locs","label":"Locs"},{"key":"natural","label":"Natural styles"},{"key":"wigs","label":"Wigs or weaves"},{"key":"short","label":"A short cut"},{"key":"unsure","label":"Not sure yet"}]',
  '{after_save}','members','next_style',true,10),
 ('9a5e0b1e-0008-4b34-9d1a-5e0b1e000008','Did you wear a style from this list this year?',
  '[{"key":"several","label":"Yes, more than one"},{"key":"one","label":"Yes, one"},{"key":"want","label":"Not yet, but I want to"},{"key":"no","label":"No"}]',
  '{rankings}','everyone','ranking_check',true,10),
 ('9a5e0b1e-0009-4b34-9d1a-5e0b1e000009','How do most of your clients find you?',
  '[{"key":"word","label":"Word of mouth"},{"key":"instagram","label":"Instagram"},{"key":"tiktok","label":"TikTok"},{"key":"whatsapp","label":"WhatsApp"},{"key":"walk_in","label":"Walk-ins"},{"key":"matlao","label":"Matlao"}]',
  '{business,promote}','businesses','client_source',true,5),
 ('9a5e0b1e-0010-4b34-9d1a-5e0b1e000010','Which products do you use most on clients?',
  '[{"key":"local","label":"Ghanaian brands"},{"key":"imported","label":"Imported brands"},{"key":"both","label":"Both about the same"},{"key":"client","label":"Clients bring their own"}]',
  '{business}','businesses','product_use',true,10),
 ('9a5e0b1e-0011-4b34-9d1a-5e0b1e000011','Why did you choose this product?',
  '[{"key":"price","label":"The price"},{"key":"brand","label":"A brand I trust"},{"key":"stylist","label":"My stylist recommended it"},{"key":"reviews","label":"Reviews"},{"key":"try","label":"To try something new"}]',
  '{after_delivery}','members','purchase_reason',true,10),
 ('9a5e0b1e-0012-4b34-9d1a-5e0b1e000012','How did you choose who to book?',
  '[{"key":"posts","label":"Their posts"},{"key":"reviews","label":"Reviews"},{"key":"price","label":"The price"},{"key":"near","label":"Close to me"},{"key":"friend","label":"A friend recommended them"}]',
  '{after_booking}','members','booking_reason',false,10)
ON CONFLICT (id) DO NOTHING;
