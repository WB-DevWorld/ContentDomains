# Staging test data (M-082)

Admin > Test data on staging (`/admin/test-data/`) loads sample accounts, posts and activity so every Matlao feature can be seen working, and removes all of it again with one button. The owner asked for it on 13 December 2026: at least three examples of every feature, real photos and videos from the internet, nothing made with AI, never in production.

## Safety

- The API refuses to load or remove unless `APP_ORIGIN` is plainly staging or local (`isStagingOrigin`, the M-056 rule). It is refused on matlao.com and www.matlao.com.
- Only a Matlao admin (staff role `admin`) can use it.
- Every test account has the import key prefix `test-data:` and is Matlao-managed. Every test identity has the issuer `urn:matlao:test-data`, which AccessLobby never issues, so nobody can sign in as one. Test places (added only where staging has no approved locality of that name) have source `matlao-test-data`. Waitlist e-mails start `matlao-test-data+` at example.com. Notifications have keys starting `test-data:`.
- **Remove all test data** deletes every row that belongs to those accounts or hangs off them (including real members' likes, comments and saves on test posts), sends a switched-in staff session back to its own account, and deletes the stored files (failures go to the storage retry queue). `commerce_events` is append-only (M-074): test events stay but are detached from the removed accounts.

## What it loads

- 21 accounts: 14 personal, 6 organisations (business ×2, cooperative, educational institution, community organisation, association) and one curated account. At least three accounts on each plan (Free, Basic, Plus, Pro, Max, Ultra). Subscriptions active, in grace and lapsed (three each), three scheduled changes, and simulated invoices (paid, awaiting payment, void). Organisation members as owner, editor and viewer. Test identities cannot hold staff roles: the API cannot write staff grants (by design), so staff screens are tested with your own staff account.
- 45 posts: single photos, carousels of 2 to 4, six videos, public and private narration, three curated posts without narration, hashtags, media descriptions, private notes, and posts and collections that are public, private, shared with one person or link-only (within each plan's limits).
- Library items, shared media and Studio drafts; 15 products and services (three archived), own and third-party service attachments (active and awaiting review); seven enquiries with messages in every state, message reports and reviews with seller replies.
- Comments three levels deep, hidden and removed comments, likes, saves, follows, blocks, post/comment/profile reports in each state, and moderation (one post hidden, one returned to its creator, one flagged, one listing hidden).
- Featured members (staff and member activations), six simulated Promote campaigns (active with impressions and charges, in review, awaiting payment, ended, declined), shop bags and simulated orders, revenue events, locality requests (pending, approved, rejected), account deletion requests (pending and cancelled), invite codes (unused, used, revoked), waitlist entries and notifications.
- Rankings and keyword research: five hairstyle ranking lists with the topic "Hairstyles (test data)" (Ghana female and male 2026 and Nigeria everyone 2026 published; Ghana female 2025 withdrawn; Kenya female 2026 draft) and three keyword batches (search trends for Ghana and for Lagos, Nigeria; DataForSEO-style volumes for Ghana). Every position, number and source is invented and says so on the list ("Matlao test data (not real research)"). They show on the public Rankings page and Admin > Research, and are removed with the rest.
- The admin who loads it also gets test followers, follows, likes, saves, three shares (a post, a collection and a photo) and three notifications on their own account, all removed with the rest.

To see a test member's own pages (Activity, Library, Saved, drafts, notifications), an account manager switches into the account from Curated accounts.

Narration: Wikimedia Commons has no freely licensed recordings of people talking about hair, so narrations are real recordings from markets and musicians in Ghana and Nigeria. AI transcripts and articles for those posts will be thin or go to staff; record a real narration in the Studio to test that path.

## Sources

Every file is fetched from Wikimedia Commons when the data loads; the licence, author and page are read from Commons and stored on each media item (`source = licensed`, `source_credit`, `source_licence`).

| Type | File (Commons page) | Licence | Author |
| --- | --- | --- | --- |
| Photo | [Loc attachments beginning 2014-06-16 11-12.jpg](https://commons.wikimedia.org/wiki/File:Loc_attachments_beginning_2014-06-16_11-12.jpg) | CC BY-SA 3.0 | User:Nubian24 |
| Photo | [Loc attachments ending 2014-06-16 11-13.jpg](https://commons.wikimedia.org/wiki/File:Loc_attachments_ending_2014-06-16_11-13.jpg) | CC BY-SA 3.0 | User:Nubian24 |
| Photo | [Making locs 2014-06-16 11-15.JPG](https://commons.wikimedia.org/wiki/File:Making_locs_2014-06-16_11-15.JPG) | CC BY-SA 3.0 | User:Nubian24 |
| Photo | [African girl braids.jpg](https://commons.wikimedia.org/wiki/File:African_girl_braids.jpg) | CC BY-SA 4.0 | Cestmoicarisse |
| Photo | [Zweifarbige Braids.JPG](https://commons.wikimedia.org/wiki/File:Zweifarbige_Braids.JPG) | CC BY-SA 3.0 | 4028mdk09 |
| Photo | [Cornrows.jpg](https://commons.wikimedia.org/wiki/File:Cornrows.jpg) | CC0 | @photosbyphab |
| Photo | [Natural hair.jpg](https://commons.wikimedia.org/wiki/File:Natural_hair.jpg) | CC0 | @photosbyphab |
| Photo | [West African woman braiding girl's hair.jpg](https://commons.wikimedia.org/wiki/File:West_African_woman_braiding_girl%27s_hair.jpg) | CC BY-SA 4.0 | Christine Xuereb Seidu |
| Photo | [Braider at a hair salon.jpg](https://commons.wikimedia.org/wiki/File:Braider_at_a_hair_salon.jpg) | CC BY-SA 4.0 | Adaku Nwakanma |
| Photo | [Hair braiding in the alley.jpg](https://commons.wikimedia.org/wiki/File:Hair_braiding_in_the_alley.jpg) | CC BY-SA 4.0 | Joycedzide |
| Photo | [Braiding hair 02.jpg](https://commons.wikimedia.org/wiki/File:Braiding_hair_02.jpg) | CC BY-SA 4.0 | Xopolino |
| Photo | [Braiding hair 03.jpg](https://commons.wikimedia.org/wiki/File:Braiding_hair_03.jpg) | CC BY-SA 4.0 | Xopolino |
| Photo | [Braiding hair 04.jpg](https://commons.wikimedia.org/wiki/File:Braiding_hair_04.jpg) | CC BY-SA 4.0 | Xopolino |
| Photo | [Ghanaian woman hairstyle colour.jpg](https://commons.wikimedia.org/wiki/File:Ghanaian_woman_hairstyle_colour.jpg) | CC BY-SA 4.0 | Fquasie |
| Photo | [Afro Ghanaian lady.jpg](https://commons.wikimedia.org/wiki/File:Afro_Ghanaian_lady.jpg) | CC BY-SA 4.0 | Fquasie |
| Photo | [Hairstyle 2.jpg](https://commons.wikimedia.org/wiki/File:Hairstyle_2.jpg) | CC BY-SA 4.0 | Fquasie |
| Photo | [Hairstyle 3.jpg](https://commons.wikimedia.org/wiki/File:Hairstyle_3.jpg) | CC BY-SA 4.0 | Fquasie |
| Photo | [Female fashionista.jpg](https://commons.wikimedia.org/wiki/File:Female_fashionista.jpg) | CC BY-SA 4.0 | Fquasie |
| Photo | [Hairstyle in Ghana.jpg](https://commons.wikimedia.org/wiki/File:Hairstyle_in_Ghana.jpg) | CC BY-SA 4.0 | Fquasie |
| Photo | [Hairstyle in Ghana 2.jpg](https://commons.wikimedia.org/wiki/File:Hairstyle_in_Ghana_2.jpg) | CC BY-SA 4.0 | Fquasie |
| Photo | [Hairstyle in Ghana 3.jpg](https://commons.wikimedia.org/wiki/File:Hairstyle_in_Ghana_3.jpg) | CC BY-SA 4.0 | Fquasie |
| Photo | [Art festival.jpg](https://commons.wikimedia.org/wiki/File:Art_festival.jpg) | CC BY-SA 4.0 | Fquasie |
| Photo | [Street Art festival in Ghana.jpg](https://commons.wikimedia.org/wiki/File:Street_Art_festival_in_Ghana.jpg) | CC BY-SA 4.0 | Fquasie |
| Photo | [Hairstyle through Patriotism.jpg](https://commons.wikimedia.org/wiki/File:Hairstyle_through_Patriotism.jpg) | CC BY-SA 4.0 | Fquasie |
| Photo | [Adepa hairstyle.jpg](https://commons.wikimedia.org/wiki/File:Adepa_hairstyle.jpg) | CC BY-SA 4.0 | Uprising Man |
| Photo | [Girls in the hairdressing class.jpg](https://commons.wikimedia.org/wiki/File:Girls_in_the_hairdressing_class.jpg) | CC BY-SA 4.0 | AF PEACE |
| Photo | [Mid-fade 01.jpg](https://commons.wikimedia.org/wiki/File:Mid-fade_01.jpg) | CC0 | Classic Barbers |
| Photo | [Mid-fade 02.jpg](https://commons.wikimedia.org/wiki/File:Mid-fade_02.jpg) | CC0 | Classic Barbers |
| Photo | [Mid-fade 03.jpg](https://commons.wikimedia.org/wiki/File:Mid-fade_03.jpg) | CC0 | Classic Barbers |
| Photo | [Mid-fade 06.jpg](https://commons.wikimedia.org/wiki/File:Mid-fade_06.jpg) | CC0 | Classic Barbers |
| Photo | [Plaiting hair with Braids.jpg](https://commons.wikimedia.org/wiki/File:Plaiting_hair_with_Braids.jpg) | CC BY-SA 4.0 | Olgatladi2020 |
| Photo | [Plaiting hair using braids.jpg](https://commons.wikimedia.org/wiki/File:Plaiting_hair_using_braids.jpg) | CC BY-SA 4.0 | Olgatladi2020 |
| Photo | [Cornrow Hairstyling.jpg](https://commons.wikimedia.org/wiki/File:Cornrow_Hairstyling.jpg) | CC BY-SA 4.0 | Nwonwu Uchechukwu P |
| Photo | [Twisted natural hair.jpg](https://commons.wikimedia.org/wiki/File:Twisted_natural_hair.jpg) | CC0 | MOMPATI 2 |
| Photo | [Natural twisted hair.jpg](https://commons.wikimedia.org/wiki/File:Natural_twisted_hair.jpg) | CC0 | MOMPATI 2 |
| Photo | [Combing Afro hair 01.jpg](https://commons.wikimedia.org/wiki/File:Combing_Afro_hair_01.jpg) | CC BY-SA 4.0 | Adesolive |
| Photo | [Combing Afro hair 02.jpg](https://commons.wikimedia.org/wiki/File:Combing_Afro_hair_02.jpg) | CC BY-SA 4.0 | Adesolive |
| Photo | [Combing Afro hair 03.jpg](https://commons.wikimedia.org/wiki/File:Combing_Afro_hair_03.jpg) | CC BY-SA 4.0 | Adesolive |
| Photo | [Combing Afro hair 04.jpg](https://commons.wikimedia.org/wiki/File:Combing_Afro_hair_04.jpg) | CC BY-SA 4.0 | Adesolive |
| Photo | [Braiding a child's hair.jpg](https://commons.wikimedia.org/wiki/File:Braiding_a_child%27s_hair.jpg) | CC BY-SA 4.0 | Meritkosy |
| Photo | [A woman braiding hair with extensions.jpg](https://commons.wikimedia.org/wiki/File:A_woman_braiding_hair_with_extensions.jpg) | CC BY-SA 4.0 | Meritkosy |
| Photo | [Hairs (7265606626).jpg](https://commons.wikimedia.org/wiki/File:Hairs_%287265606626%29.jpg) | CC BY 2.0 | istolethetv from Hong Kong, China |
| Photo | [Shea Butter balls.jpg](https://commons.wikimedia.org/wiki/File:Shea_Butter_balls.jpg) | CC BY-SA 4.0 | Hanay |
| Photo | [Whipped Shea butter.jpg](https://commons.wikimedia.org/wiki/File:Whipped_Shea_butter.jpg) | CC BY-SA 4.0 | Henny07 |
| Photo | [A young lady selling shea butter in Ghana.jpg](https://commons.wikimedia.org/wiki/File:A_young_lady_selling_shea_butter_in_Ghana.jpg) | CC BY-SA 4.0 | Mwintirew |
| Photo | [A Ghanain Barber 6.jpg](https://commons.wikimedia.org/wiki/File:A_Ghanain_Barber_6.jpg) | CC BY-SA 4.0 | Gkbediako |
| Photo | [Fade Hair Cut.jpg](https://commons.wikimedia.org/wiki/File:Fade_Hair_Cut.jpg) | CC BY-SA 4.0 | Truth678 |
| Photo | [Outdoor Barbering Ritual, Grooming and Social Practice.jpg](https://commons.wikimedia.org/wiki/File:Outdoor_Barbering_Ritual%2C_Grooming_and_Social_Practice.jpg) | CC BY-SA 4.0 | LondekaT |
| Photo | [Cabelo-tettenhall.jpg](https://commons.wikimedia.org/wiki/File:Cabelo-tettenhall.jpg) | CC BY-SA 4.0 | Badgernet |
| Photo | [Backwards salon hair wash.jpg](https://commons.wikimedia.org/wiki/File:Backwards_salon_hair_wash.jpg) | CC0 | KnibbsCharlton12 |
| Photo | [African Ebony hand carved comb set.jpg](https://commons.wikimedia.org/wiki/File:African_Ebony_hand_carved_comb_set.jpg) | CC BY-SA 4.0 | Nyuso Za Nairobi |
| Photo | [African kenkey hair treatment.jpg](https://commons.wikimedia.org/wiki/File:African_kenkey_hair_treatment.jpg) | CC BY-SA 4.0 | Emmanuel Mettle |
| Photo | [AFRO FRINGE WIG.jpg](https://commons.wikimedia.org/wiki/File:AFRO_FRINGE_WIG.jpg) | CC BY-SA 4.0 | Wendygyadu |
| Photo | [Wig 2.jpg](https://commons.wikimedia.org/wiki/File:Wig_2.jpg) | CC BY-SA 4.0 | Photogbeleyi |
| Photo | [Wig making.jpg](https://commons.wikimedia.org/wiki/File:Wig_making.jpg) | CC BY 4.0 | Goodymeraj |
| Video | [Barber.webm](https://commons.wikimedia.org/wiki/File:Barber.webm) | CC BY-SA 4.0 | daSupremo |
| Video | [Barber 2.webm](https://commons.wikimedia.org/wiki/File:Barber_2.webm) | CC BY-SA 4.0 | daSupremo |
| Video | [Video of a woman making hair.webm](https://commons.wikimedia.org/wiki/File:Video_of_a_woman_making_hair.webm) | CC0 | Akum20 |
| Video | [Hair being plaited with careful skill.webm](https://commons.wikimedia.org/wiki/File:Hair_being_plaited_with_careful_skill.webm) | CC BY-SA 4.0 | Leticia Nabunje |
| Video | [Traditional hair.webm](https://commons.wikimedia.org/wiki/File:Traditional_hair.webm) | CC BY-SA 4.0 | Anumodu favour Amarachi |
| Video | [Hair cutting in Botswana.webm](https://commons.wikimedia.org/wiki/File:Hair_cutting_in_Botswana.webm) | CC0 | Blackgirlmighty |
| Recording | [Traders and buyers at Ponpo Market (audio recording).ogg](https://commons.wikimedia.org/wiki/File:Traders_and_buyers_at_Ponpo_Market_%28audio_recording%29.ogg) | CC BY-SA 4.0 | Bembety |
| Recording | [Audio of Pantami Market, Gombe State.ogg](https://commons.wikimedia.org/wiki/File:Audio_of_Pantami_Market%2C_Gombe_State.ogg) | CC BY-SA 4.0 | Bembety |
| Recording | [Dagomba Violin In Northern Ghana.ogg](https://commons.wikimedia.org/wiki/File:Dagomba_Violin_In_Northern_Ghana.ogg) | CC BY-SA 4.0 | Ibn Shiraz |
| Recording | [The Warriors Dance Tune of Dagombas in Northern Ghana.ogg](https://commons.wikimedia.org/wiki/File:The_Warriors_Dance_Tune_of_Dagombas_in_Northern_Ghana.ogg) | CC BY-SA 4.0 | Ibn Shiraz |
