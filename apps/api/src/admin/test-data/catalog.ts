/**
 * Staging test data (M-082): the people, posts and activity the owner asked for on
 * 13 December 2026 so every Matlao feature can be seen working on staging. Every
 * photo, video and recording is a real, freely licensed file on Wikimedia Commons,
 * named here by its Commons title; nothing is made with AI. Licence, author and page
 * are read from Commons when the data is loaded and kept on each media item.
 * The full source list is docs/testing/STAGING-TEST-DATA.md.
 */

export type Plan = 'Free' | 'Basic' | 'Plus' | 'Pro' | 'Max' | 'Ultra';
export type Interval = 'monthly' | 'quarterly' | 'annual';
export type OrgType = 'business' | 'cooperative' | 'educational_institution' | 'community_organization' | 'association';

export type TestAccount = {
  key: string; name: string; handle: string; bio: string; portrait: string; place: string;
  org?: OrgType; category?: string;
  /** Current plan in accounts.plan. A lapsed member shows Free here and the old plan on the subscription. */
  plan: Plan;
  subscription?: { plan: Exclude<Plan, 'Free'>; interval: Interval; status: 'active' | 'grace' | 'lapsed'; scheduled?: { plan: Plan; interval: Interval } };
  /** A personal account gets a test identity (never able to sign in) so roles and memberships can be shown. */
  person?: boolean;
};

export const TEST_ISSUER = 'urn:matlao:test-data';
export const KEY_PREFIX = 'test-data:';
export const PLACE_SOURCE = 'matlao-test-data';
export const EVENT_PREFIX = 'test-data:';
export const WAITLIST_PREFIX = 'matlao-test-data+';

const BIO = (text: string) => `${text}\n\nTest account on Matlao staging. Sample data for testing only.`;

export const ACCOUNTS: TestAccount[] = [
  { key: 'ama', name: 'Ama Owusu', handle: 'ama_owusu_test', person: true, plan: 'Free', place: 'Osu', portrait: 'Natural hair.jpg',
    bio: BIO('Saving styles for my next salon visit. Mostly braids and twists.') },
  { key: 'kofi', name: 'Kofi Mensah', handle: 'kofi_mensah_test', person: true, plan: 'Free', place: 'Madina', portrait: 'Mid-fade 01.jpg',
    subscription: { plan: 'Basic', interval: 'monthly', status: 'lapsed' }, bio: BIO('Looking for a good barber close to Madina.') },
  { key: 'selorm', name: 'Selorm Agbeko', handle: 'selorm_agbeko_test', person: true, plan: 'Free', place: 'Ho', portrait: 'Afro Ghanaian lady.jpg',
    subscription: { plan: 'Pro', interval: 'quarterly', status: 'lapsed' }, bio: BIO('Community volunteer. Natural hair, simple routines.') },
  { key: 'nana', name: 'Nana Adjei', handle: 'nana_adjei_test', person: true, plan: 'Free', place: 'Tamale', portrait: 'Twisted natural hair.jpg',
    subscription: { plan: 'Plus', interval: 'annual', status: 'lapsed' }, bio: BIO('Shea butter everything. Learning to twist my own hair.') },
  { key: 'quickdeals', name: 'Quick Hair Deals GH', handle: 'quick_hair_deals_test', person: true, plan: 'Basic', place: 'Kaneshie', portrait: 'Hairs (7265606626).jpg',
    subscription: { plan: 'Basic', interval: 'monthly', status: 'active' }, bio: BIO('Cheap wigs!!! DM for wholesale prices. (A deliberately spammy test profile for reports and blocks.)') },
  { key: 'esi', name: 'Esi Boateng', handle: 'esi_braids_test', person: true, plan: 'Basic', place: 'Osu', portrait: 'Braider at a hair salon.jpg',
    subscription: { plan: 'Basic', interval: 'monthly', status: 'active' }, bio: BIO('Braider in Osu for 9 years. Knotless, box braids and cornrows.') },
  { key: 'academy', name: 'Accra Hair Academy', handle: 'accra_hair_academy_test', org: 'educational_institution', category: 'Hairdressing school', plan: 'Basic', place: 'Adabraka', portrait: 'Girls in the hairdressing class.jpg',
    subscription: { plan: 'Basic', interval: 'annual', status: 'active', scheduled: { plan: 'Basic', interval: 'monthly' } }, bio: BIO('Six-month braiding and barbering courses. Student work posted weekly.') },
  { key: 'quickdeals-shop', name: 'Quick Deals Wigs Outlet', handle: 'quick_deals_outlet_test', org: 'business', category: 'Wig seller', plan: 'Basic', place: 'Kaneshie', portrait: 'Wig 2.jpg',
    subscription: { plan: 'Basic', interval: 'quarterly', status: 'active' }, bio: BIO('Wholesale wigs and bundles. Kaneshie market.') },
  { key: 'yaw', name: 'Yaw Darko', handle: 'yaw_cuts_test', person: true, plan: 'Plus', place: 'Madina', portrait: 'Fade Hair Cut.jpg',
    subscription: { plan: 'Plus', interval: 'quarterly', status: 'grace' }, bio: BIO('Barber. Fades, line-ups and beard work. Madina Zongo junction.') },
  { key: 'akosua', name: 'Akosua Asante', handle: 'akosua_naturals_test', person: true, plan: 'Plus', place: 'East Legon', portrait: 'Adepa hairstyle.jpg',
    subscription: { plan: 'Plus', interval: 'monthly', status: 'active' }, bio: BIO('Natural hair creator. Twists, wash days and protective styles.') },
  { key: 'shea', name: "Tamale Shea Women's Cooperative", handle: 'tamale_shea_coop_test', org: 'cooperative', category: 'Shea butter producer', plan: 'Plus', place: 'Tamale', portrait: 'Shea Butter balls.jpg',
    subscription: { plan: 'Plus', interval: 'quarterly', status: 'active' }, bio: BIO('Forty women making unrefined shea butter for hair and skin.') },
  { key: 'abena', name: 'Abena Kyei', handle: 'abena_wigs_test', person: true, plan: 'Pro', place: 'Spintex', portrait: 'AFRO FRINGE WIG.jpg',
    subscription: { plan: 'Pro', interval: 'monthly', status: 'active' }, bio: BIO('Wig maker. Custom units, fringe wigs and revamps.') },
  { key: 'kwame', name: 'Kwame Ofori', handle: 'kwame_locs_test', person: true, plan: 'Pro', place: 'Kumasi', portrait: 'Making locs 2014-06-16 11-15.JPG',
    subscription: { plan: 'Pro', interval: 'quarterly', status: 'active', scheduled: { plan: 'Basic', interval: 'quarterly' } }, bio: BIO('Loctician. Starter locs, attachments and retwists.') },
  { key: 'osu', name: 'Osu Braids Studio', handle: 'osu_braids_studio_test', org: 'business', category: 'Braiding salon', plan: 'Pro', place: 'Osu', portrait: 'Plaiting hair with Braids.jpg',
    subscription: { plan: 'Pro', interval: 'annual', status: 'active' }, bio: BIO('Walk-in braiding salon on Oxford Street. Six braiders.') },
  { key: 'northern', name: 'Northern Natural Hair Circle', handle: 'northern_natural_test', org: 'community_organization', category: 'Hair meet-up group', plan: 'Pro', place: 'Tamale', portrait: 'Zweifarbige Braids.JPG',
    subscription: { plan: 'Pro', interval: 'monthly', status: 'grace' }, bio: BIO('Monthly meet-ups for natural hair in the north.') },
  { key: 'efua', name: 'Efua Sarpong', handle: 'efua_styles_test', person: true, plan: 'Max', place: 'Cantonments', portrait: 'Female fashionista.jpg',
    subscription: { plan: 'Max', interval: 'monthly', status: 'grace' }, bio: BIO('Festival and editorial hair. Colour, sculpting and statement styles.') },
  { key: 'kojo', name: 'Kojo Amankwah', handle: 'kojo_barber_test', person: true, plan: 'Max', place: 'Accra New Town', portrait: 'A Ghanain Barber 6.jpg',
    subscription: { plan: 'Max', interval: 'annual', status: 'active' }, bio: BIO('Barber in Accra New Town. Low cuts, waves and beard trims.') },
  { key: 'kumasi', name: 'Kumasi Barbers Association', handle: 'kumasi_barbers_test', org: 'association', category: 'Barbers association', plan: 'Max', place: 'Kumasi', portrait: 'Outdoor Barbering Ritual, Grooming and Social Practice.jpg',
    subscription: { plan: 'Max', interval: 'quarterly', status: 'active' }, bio: BIO('Barbers across Kumasi sharing work and training.') },
  { key: 'adwoa', name: 'Adwoa Frimpong', handle: 'adwoa_frimpong_test', person: true, plan: 'Ultra', place: 'Airport Residential', portrait: 'Ghanaian woman hairstyle colour.jpg',
    subscription: { plan: 'Ultra', interval: 'annual', status: 'active', scheduled: { plan: 'Max', interval: 'annual' } }, bio: BIO('Hair artist. Ghana colours, sculpted braids and big festival looks.') },
  { key: 'yaa', name: 'Yaa Agyeman', handle: 'yaa_salon_test', person: true, plan: 'Ultra', place: 'Labone', portrait: 'Backwards salon hair wash.jpg',
    subscription: { plan: 'Ultra', interval: 'monthly', status: 'active' }, bio: BIO('Salon owner. Wash days, treatments and hand-made combs.') },
];

/** Organization members: owner, editor and viewer for every organization account. */
export const MEMBERSHIPS: [org: string, person: string, role: 'owner' | 'editor' | 'viewer'][] = [
  ['osu', 'esi', 'owner'], ['osu', 'akosua', 'editor'], ['osu', 'ama', 'viewer'],
  ['academy', 'efua', 'owner'], ['academy', 'yaw', 'editor'], ['academy', 'kofi', 'viewer'],
  ['shea', 'nana', 'owner'], ['shea', 'ama', 'editor'], ['shea', 'adwoa', 'viewer'],
  ['northern', 'kwame', 'owner'], ['northern', 'selorm', 'editor'], ['northern', 'yaa', 'viewer'],
  ['kumasi', 'kojo', 'owner'], ['kumasi', 'yaw', 'editor'], ['kumasi', 'kofi', 'viewer'],
  ['quickdeals-shop', 'quickdeals', 'owner'], ['quickdeals-shop', 'abena', 'viewer'], ['quickdeals-shop', 'selorm', 'editor'],
];

/** Localities: an approved fine place with this name is used when staging has one; otherwise a test place is added. */
export const PLACES: Record<string, string> = {
  Osu: 'Accra', Madina: 'Accra', 'East Legon': 'Accra', Adabraka: 'Accra', Kaneshie: 'Accra', Spintex: 'Accra', Cantonments: 'Accra',
  'Accra New Town': 'Accra', 'Airport Residential': 'Accra', Labone: 'Accra', Ho: 'Volta', Tamale: 'Northern', Kumasi: 'Ashanti',
};

export type Visibility = 'public' | 'private' | 'person' | 'link';
export type TestPost = {
  key: string; owner: string; collection: string; media: string[]; place?: string;
  /** Audio file used as this post's narration, or null for a curated post without one. */
  narration: string | null; narrationPrivate?: boolean;
  caption: string; hashtags: string[]; privateContext?: string; visibility?: Visibility; shareWith?: string[];
  daysAgo: number;
};

export const AUDIO = {
  market: 'Traders and buyers at Ponpo Market (audio recording).ogg',
  bigMarket: 'Audio of Pantami Market, Gombe State.ogg',
  violin: 'Dagomba Violin In Northern Ghana.ogg',
  dance: 'The Warriors Dance Tune of Dagombas in Northern Ghana.ogg',
};
const { market, bigMarket, violin, dance } = AUDIO;

export const POSTS: TestPost[] = [
  { key: 'p01', owner: 'esi', collection: 'Knotless and box braids', media: ['Braider at a hair salon.jpg', 'Plaiting hair with Braids.jpg', 'Plaiting hair using braids.jpg'], narration: market, daysAgo: 20,
    caption: 'Mid-back knotless braids, start to finish. Six hours with two of us working. Ask for the feed-in method if your edges are tender.', hashtags: ['knotless', 'boxbraids', 'osu'], privateContext: 'Client used 4 packs of 1B. Charged GHS 450.' },
  { key: 'p02', owner: 'esi', collection: 'Knotless and box braids', media: ['A woman braiding hair with extensions.jpg'], narration: bigMarket, daysAgo: 18, visibility: 'private',
    caption: 'Private note to self: how I section for extensions on thick hair.', hashtags: ['extensions'] },
  { key: 'p03', owner: 'esi', collection: 'Braiding videos', media: ['Hair being plaited with careful skill.webm'], narration: violin, daysAgo: 9,
    caption: 'Short clip of the plaiting rhythm. Tension even, parts clean.', hashtags: ['braiding', 'process'] },
  { key: 'p04', owner: 'yaw', collection: 'Fades', media: ['Mid-fade 01.jpg', 'Mid-fade 02.jpg'], narration: dance, daysAgo: 16,
    caption: 'Mid fade with a sharp line-up. Front and side views.', hashtags: ['midfade', 'barber', 'madina'] },
  { key: 'p05', owner: 'yaw', collection: 'Fades', media: ['Barber.webm'], narration: market, daysAgo: 7,
    caption: 'Finishing with a little cream for shine. Filmed in Accra New Town.', hashtags: ['barberlife'] },
  { key: 'p06', owner: 'yaw', collection: 'Fades', media: ['Fade Hair Cut.jpg'], narration: bigMarket, daysAgo: 4, visibility: 'person', shareWith: ['kofi'],
    caption: 'Shared only with Kofi: a fade I am still practising.', hashtags: ['practice'] },
  { key: 'p07', owner: 'academy', collection: 'Student work', media: ['Girls in the hairdressing class.jpg'], narration: violin, daysAgo: 22,
    caption: 'Week three: our students on twists. Everyone finished a full head today.', hashtags: ['hairschool', 'twists'] },
  { key: 'p08', owner: 'academy', collection: 'Student work', media: ['Braiding hair 02.jpg', 'Braiding hair 03.jpg', 'Braiding hair 04.jpg'], narration: dance, daysAgo: 13,
    caption: 'Three-strand practice on long hair. Good tension from the whole class.', hashtags: ['braiding', 'students'] },
  { key: 'p09', owner: 'academy', collection: 'Class demos', media: ['Traditional hair.webm'], narration: market, daysAgo: 6,
    caption: 'Demo for the drama class: a traditional threaded style.', hashtags: ['traditional', 'threading'] },
  { key: 'p10', owner: 'akosua', collection: 'Twists', media: ['Adepa hairstyle.jpg'], narration: bigMarket, daysAgo: 19,
    caption: 'Adepa, a Ghanaian twist style. Done at a salon in Greater Accra, held two weeks.', hashtags: ['adepa', 'naturalhair', 'twists'] },
  { key: 'p11', owner: 'akosua', collection: 'Twists', media: ['Twisted natural hair.jpg', 'Natural twisted hair.jpg'], narration: violin, daysAgo: 11,
    caption: 'Two-strand twists on my own hair, day one and day five.', hashtags: ['twistout', 'washday'] },
  { key: 'p12', owner: 'akosua', collection: 'Wash day', media: ['Combing Afro hair 01.jpg', 'Combing Afro hair 02.jpg', 'Combing Afro hair 03.jpg', 'Combing Afro hair 04.jpg'], narration: dance, daysAgo: 3,
    caption: 'Detangling from the ends up with a wide-tooth comb. Four steps, no breakage.', hashtags: ['detangling', 'washday', 'naturalhair'] },
  { key: 'p13', owner: 'shea', collection: 'Our shea butter', media: ['Shea Butter balls.jpg', 'Whipped Shea butter.jpg'], narration: market, daysAgo: 21,
    caption: 'Unrefined shea butter in balls, and whipped for hair. Made by our members in Tamale.', hashtags: ['sheabutter', 'tamale', 'naturalcare'] },
  { key: 'p14', owner: 'shea', collection: 'Our shea butter', media: ['A young lady selling shea butter in Ghana.jpg'], narration: bigMarket, daysAgo: 10,
    caption: 'Market day. Bring a container and buy by the cup.', hashtags: ['sheabutter', 'market'] },
  { key: 'p15', owner: 'shea', collection: 'Treatments', media: ['African kenkey hair treatment.jpg'], narration: violin, daysAgo: 5, visibility: 'person', shareWith: ['ama', '$caller'],
    caption: 'Shared with a few people: an old-style fermented treatment we are testing.', hashtags: ['treatment'] },
  { key: 'p16', owner: 'abena', collection: 'Wig builds', media: ['AFRO FRINGE WIG.jpg'], narration: dance, narrationPrivate: true, daysAgo: 17,
    caption: 'Afro fringe unit in black and wine. Made to order, any head size.', hashtags: ['wig', 'afrowig', 'fringe'] },
  { key: 'p17', owner: 'abena', collection: 'Wig builds', media: ['Wig making.jpg'], narration: market, daysAgo: 12,
    caption: 'Building a unit by hand: ventilating the lace takes the longest.', hashtags: ['wigmaking'] },
  { key: 'p18', owner: 'abena', collection: 'Inspiration', media: ['Wig 2.jpg', 'Hairs (7265606626).jpg'], narration: bigMarket, daysAgo: 2, visibility: 'link',
    caption: 'Link only. Inspiration board: curly units and a street full of wig heads.', hashtags: ['wigs', 'inspo'] },
  { key: 'p19', owner: 'kwame', collection: 'Loc attachments', media: ['Loc attachments beginning 2014-06-16 11-12.jpg', 'Loc attachments ending 2014-06-16 11-13.jpg'], narration: violin, daysAgo: 15,
    caption: 'Loc attachments: before and after. Length added in one sitting.', hashtags: ['locs', 'locattachments', 'kumasi'] },
  { key: 'p20', owner: 'kwame', collection: 'Loc attachments', media: ['Making locs 2014-06-16 11-15.JPG'], narration: dance, narrationPrivate: true, daysAgo: 8,
    caption: 'Making locs with a crochet tool. The narration on this one is private.', hashtags: ['locs', 'crochet'] },
  { key: 'p21', owner: 'kwame', collection: 'Videos', media: ['Video of a woman making hair.webm'], narration: market, daysAgo: 1,
    caption: 'Fulani braids in progress, filmed in a salon. Braids by a friend I recommend.', hashtags: ['fulanibraids'] },
  { key: 'p22', owner: 'osu', collection: 'Cornrows', media: ['Cornrow Hairstyling.jpg', 'Cornrows.jpg'], narration: bigMarket, daysAgo: 14,
    caption: 'Cornrows straight back, finished with a soft edge. Walk-ins welcome.', hashtags: ['cornrows', 'osu', 'braidingsalon'] },
  { key: 'p23', owner: 'osu', collection: 'Cornrows', media: ['Hair braiding in the alley.jpg'], narration: violin, daysAgo: 9,
    caption: 'When the salon is full we braid outside. Same care, more breeze.', hashtags: ['streetsalon'] },
  { key: 'p24', owner: 'osu', collection: 'Kids styles', media: ["West African woman braiding girl's hair.jpg", "Braiding a child's hair.jpg"], narration: dance, daysAgo: 6,
    caption: 'Gentle braids for children. Short sessions with breaks.', hashtags: ['kidsbraids'] },
  { key: 'p25', owner: 'northern', collection: 'Meet-up looks', media: ['Natural hair.jpg'], narration: market, daysAgo: 23,
    caption: 'From last month’s meet-up: a soft natural shape after a twist-out.', hashtags: ['naturalhair', 'meetup'] },
  { key: 'p26', owner: 'northern', collection: 'Meet-up looks', media: ['Zweifarbige Braids.JPG'], narration: bigMarket, narrationPrivate: true, daysAgo: 12,
    caption: 'Two-colour Senegalese twists from a member. Narration private.', hashtags: ['senegalesetwists'] },
  { key: 'p27', owner: 'northern', collection: 'Meet-up looks', media: ['African girl braids.jpg'], narration: violin, daysAgo: 4,
    caption: 'Braids with beads, a member’s look for the weekend.', hashtags: ['braids'] },
  { key: 'p28', owner: 'efua', collection: 'Ghana colours', media: ['Ghanaian woman hairstyle colour.jpg', 'Hairstyle 2.jpg', 'Hairstyle in Ghana.jpg'], narration: dance, daysAgo: 5,
    caption: 'Red, gold and green: three festival looks built on braids and wire.', hashtags: ['ghanacolours', 'festivalhair', 'editorial'] },
  { key: 'p29', owner: 'efua', collection: 'Ghana colours', media: ['Female fashionista.jpg'], narration: market, daysAgo: 3,
    caption: 'Big afro, nothing added. Shot at the street art festival.', hashtags: ['afro', 'festival'] },
  { key: 'p30', owner: 'efua', collection: 'Behind the scenes', media: ['Hairstyle in Ghana 2.jpg', 'Hairstyle in Ghana 3.jpg'], narration: bigMarket, narrationPrivate: true, daysAgo: 10,
    caption: 'Two angles of the flag-colour sculpt. My notes on the wire frame are in the private narration.', hashtags: ['sculptedhair'] },
  { key: 'p31', owner: 'kojo', collection: 'Low cuts', media: ['A Ghanain Barber 6.jpg'], narration: violin, daysAgo: 6,
    caption: 'Saturday rush in Accra New Town. Low cut with a clean neckline.', hashtags: ['lowcut', 'barber', 'accra'] },
  { key: 'p32', owner: 'kojo', collection: 'Low cuts', media: ['Barber 2.webm'], narration: dance, daysAgo: 2,
    caption: 'Finishing touches. Cream, brush, done.', hashtags: ['barbervideo'] },
  { key: 'p33', owner: 'kojo', collection: 'Fades', media: ['Mid-fade 03.jpg', 'Mid-fade 06.jpg'], narration: market, daysAgo: 12,
    caption: 'Mid fade with a design on the side. Two clients, same week.', hashtags: ['fade', 'hairdesign'] },
  { key: 'p34', owner: 'kumasi', collection: 'Members at work', media: ['Outdoor Barbering Ritual, Grooming and Social Practice.jpg'], narration: bigMarket, daysAgo: 18,
    caption: 'An outdoor barber at work. Our members still cut under the trees on market days.', hashtags: ['outdoorbarber', 'kumasi'] },
  { key: 'p35', owner: 'kumasi', collection: 'Members at work', media: ['Hair cutting in Botswana.webm'], narration: violin, daysAgo: 7,
    caption: 'A member visiting Botswana sent this clip from a salon there.', hashtags: ['barber'] },
  { key: 'p36', owner: 'adwoa', collection: 'Festival work', media: ['Hairstyle 3.jpg', 'Art festival.jpg', 'Street Art festival in Ghana.jpg', 'Hairstyle through Patriotism.jpg'], narration: dance, daysAgo: 1,
    caption: 'Four looks from the street art festival. Red mohawk, flag braids and more.', hashtags: ['festivalhair', 'ghana', 'braids'] },
  { key: 'p37', owner: 'adwoa', collection: 'Festival work', media: ['Afro Ghanaian lady.jpg'], narration: market, narrationPrivate: true, daysAgo: 8,
    caption: 'Afro, shaped and picked out. Narration kept private for my clients.', hashtags: ['afro'] },
  { key: 'p38', owner: 'yaa', collection: 'Salon tools', media: ['African Ebony hand carved comb set.jpg'], narration: bigMarket, daysAgo: 9,
    caption: 'Hand-carved ebony combs. We sell the set at the salon.', hashtags: ['afrocomb', 'tools'] },
  { key: 'p39', owner: 'yaa', collection: 'Wash days', media: ['Cabelo-tettenhall.jpg', 'Backwards salon hair wash.jpg'], narration: violin, daysAgo: 4,
    caption: 'Our wash bay. Deep condition with steam, then a scalp massage.', hashtags: ['washday', 'salon'] },
  { key: 'p40', owner: 'quickdeals', collection: 'Deals', media: ['Hairs (7265606626).jpg'], narration: dance, daysAgo: 2,
    caption: 'CHEAPEST WIGS IN ACCRA!!! Message now for wholesale. (Test spam post for reports and moderation.)', hashtags: ['wigs', 'cheap', 'deals'] },
  { key: 'p41', owner: 'kofi', collection: 'My cuts', media: ['Fade Hair Cut.jpg'], narration: market, daysAgo: 11,
    caption: 'My first post. Fresh cut from Yaw, very happy.', hashtags: ['freshcut'] },
  { key: 'p42', owner: 'selorm', collection: 'Natural', media: ['Afro Ghanaian lady.jpg'], narration: violin, daysAgo: 15,
    caption: 'Progress photo, three months in.', hashtags: [] },
  // A Matlao-curated account may post without narration (M-020).
  { key: 'p43', owner: 'curated', collection: 'Editor picks', media: ['Hairstyle through Patriotism.jpg'], narration: null, daysAgo: 13,
    caption: 'Editor pick: national colours braided in for Independence Day.', hashtags: ['editorpick', 'ghanacolours'] },
  { key: 'p44', owner: 'curated', collection: 'Editor picks', media: ['Cornrows.jpg'], narration: null, daysAgo: 8,
    caption: 'Editor pick: neat straight-back cornrows, a style that suits everyone.', hashtags: ['editorpick', 'cornrows'] },
  { key: 'p45', owner: 'curated', collection: 'Editor picks', media: ['Mid-fade 02.jpg'], narration: null, daysAgo: 3,
    caption: 'Editor pick: a crisp mid fade from a Madina barber.', hashtags: ['editorpick', 'fade'] },
];

/** The curated (Matlao-managed, no-narration) account used by the editor picks. */
export const CURATED: TestAccount = { key: 'curated', name: 'Matlao Hair Picks (test)', handle: 'matlao_picks_test', plan: 'Ultra', place: 'Osu', portrait: 'Hairstyle in Ghana.jpg',
  bio: BIO('Curated picks from across Ghana. A Matlao-managed account.') };

/** Media kept in a Library without being on a post: for Library, sharing and drafts. */
export const LIBRARY: { owner: string; file: string; visibility: 'private' | 'person' | 'link' | 'public'; shareWith?: string[] }[] = [
  { owner: 'esi', file: 'Braiding hair 03.jpg', visibility: 'private' },
  { owner: 'yaa', file: 'Plaiting hair using braids.jpg', visibility: 'person', shareWith: ['akosua', '$caller'] },
  { owner: 'abena', file: 'Wig 2.jpg', visibility: 'link' },
  { owner: 'abena', file: 'Wig making.jpg', visibility: 'person', shareWith: ['efua'] },
  { owner: 'kojo', file: 'Mid-fade 01.jpg', visibility: 'private' },
  { owner: 'kojo', file: 'Mid-fade 03.jpg', visibility: 'person', shareWith: ['yaw', '$caller'] },
  { owner: 'akosua', file: 'Combing Afro hair 02.jpg', visibility: 'person', shareWith: ['nana'] },
  { owner: 'kwame', file: 'Loc attachments beginning 2014-06-16 11-12.jpg', visibility: 'link' },
];

/** Unpublished Studio drafts (one per account). */
export const DRAFTS: { owner: string; caption: string; library: string[] }[] = [
  { owner: 'esi', caption: 'Draft: lemonade braids, need one more photo from the side.', library: ['Braiding hair 03.jpg'] },
  { owner: 'abena', caption: 'Draft: preview of the new curly unit.', library: ['Wig 2.jpg'] },
  { owner: 'kojo', caption: 'Draft: before and after for next week.', library: ['Mid-fade 01.jpg'] },
  { owner: 'kwame', caption: 'Draft: attachments, day one.', library: ['Loc attachments beginning 2014-06-16 11-12.jpg'] },
];

export type TestOffering = { key: string; owner: string; kind: 'product' | 'service'; name: string; description: string; media: string[]; areas?: string[];
  /** Price in cedis, length in minutes and home visits, as the description says (M-173). */
  price?: number; minutes?: number; home?: boolean;
  status?: 'active' | 'archived'; attachTo?: string[]; thirdPartyOn?: { post: string; status: 'active' | 'pending_review' }[] };

export const OFFERINGS: TestOffering[] = [
  { key: 'o-esi-knotless', owner: 'esi', kind: 'service', name: 'Knotless braids, mid-back', description: 'Feed-in knotless braids to mid-back. About six hours. Hair included in 1B, 2 or 4. Price from GHS 450. I also come to your home.', price: 450, minutes: 360, home: true, media: ['Braider at a hair salon.jpg'], areas: ['Osu', 'Labone'], attachTo: ['p01'] },
  { key: 'o-esi-touchup', owner: 'esi', kind: 'service', name: 'Cornrow touch-up', description: 'Redo the front cornrows only. One hour. No longer offered.', media: [], status: 'archived' },
  { key: 'o-yaw-fade', owner: 'yaw', kind: 'service', name: 'Mid fade and line-up', description: 'Mid fade, line-up and hot towel. 45 minutes. GHS 80.', price: 80, minutes: 45, media: ['Mid-fade 01.jpg'], areas: ['Madina'], attachTo: ['p04'],
    thirdPartyOn: [{ post: 'p33', status: 'pending_review' }] },
  { key: 'o-academy-course', owner: 'academy', kind: 'service', name: 'Six-month braiding course', description: 'Weekday classes in Adabraka. Certificate at the end. Next intake in February.', media: ['Girls in the hairdressing class.jpg'], areas: ['Adabraka'], attachTo: ['p07'] },
  { key: 'o-shea-butter', owner: 'shea', kind: 'product', name: 'Unrefined shea butter, 500 g', description: 'Hand-made unrefined shea butter for hair and skin. GHS 60 a tub. Pickup in Tamale or sent by bus.', price: 60, media: ['Shea Butter balls.jpg', 'Whipped Shea butter.jpg'], attachTo: ['p13'] },
  { key: 'o-shea-whipped', owner: 'shea', kind: 'product', name: 'Whipped shea hair butter', description: 'Shea whipped with coconut oil. Softer for daily use. GHS 45 a jar.', price: 45, media: ['Whipped Shea butter.jpg'], attachTo: ['p14'] },
  { key: 'o-abena-fringe', owner: 'abena', kind: 'product', name: 'Afro fringe wig, black and wine', description: 'Two-colour afro fringe unit. Made to your head size in 7 days. GHS 900.', price: 900, media: ['AFRO FRINGE WIG.jpg'], attachTo: ['p16'] },
  { key: 'o-abena-custom', owner: 'abena', kind: 'product', name: 'Custom wig unit (old listing)', description: 'Archived listing for testing archived products.', media: [], status: 'archived' },
  { key: 'o-kwame-locs', owner: 'kwame', kind: 'service', name: 'Loc attachments and retwist', description: 'Human-hair loc attachments, then a retwist. One day. From GHS 700.', price: 700, media: ['Loc attachments ending 2014-06-16 11-13.jpg'], areas: ['Kumasi'], attachTo: ['p19'],
    thirdPartyOn: [{ post: 'p10', status: 'pending_review' }] },
  { key: 'o-osu-cornrows', owner: 'osu', kind: 'service', name: 'Cornrows with beads', description: 'Straight-back or patterned cornrows with beads. Two hours. GHS 150.', price: 150, minutes: 120, media: ['Cornrow Hairstyling.jpg'], areas: ['Osu', 'Labone', 'Cantonments'], attachTo: ['p22'],
    thirdPartyOn: [{ post: 'p27', status: 'active' }, { post: 'p21', status: 'active' }] },
  { key: 'o-kojo-lowcut', owner: 'kojo', kind: 'service', name: 'Low cut and beard trim', description: 'Low cut, beard shape and hot towel. 40 minutes. GHS 70. I also come to your home.', price: 70, minutes: 40, home: true, media: ['A Ghanain Barber 6.jpg'], areas: ['Accra New Town'], attachTo: ['p31'] },
  { key: 'o-kojo-kids', owner: 'kojo', kind: 'service', name: 'Kids cut (old listing)', description: 'Archived kids cut listing.', media: [], status: 'archived' },
  { key: 'o-yaa-combs', owner: 'yaa', kind: 'product', name: 'Hand-carved ebony comb set', description: 'Set of three ebony combs: pick, wide-tooth and tail. GHS 120.', price: 120, media: ['African Ebony hand carved comb set.jpg'], attachTo: ['p38'] },
  { key: 'o-yaa-wash', owner: 'yaa', kind: 'service', name: 'Wash and deep condition', description: 'Wash, steam deep condition and scalp massage. 90 minutes. GHS 180.', price: 180, minutes: 90, media: ['Cabelo-tettenhall.jpg'], areas: ['Labone', 'Osu'], attachTo: ['p39'] },
  { key: 'o-quick-wigs', owner: 'quickdeals', kind: 'product', name: 'Wholesale wigs (any style)', description: 'Cheap wigs!!! Any style any colour. Message for prices. (Test listing for moderation.)', media: ['Hairs (7265606626).jpg'], attachTo: ['p40'] },
];

export type TestEnquiry = { key: string; from: string; offering: string; post?: string; status: 'new' | 'responded' | 'closed' | 'reported'; messages: [from: 'buyer' | 'seller', body: string][];
  review?: { rating: number; body: string; reply?: string }; reportSellerMessages?: boolean };

export const ENQUIRIES: TestEnquiry[] = [
  { key: 'e1', from: 'ama', offering: 'o-esi-knotless', post: 'p01', status: 'responded', messages: [
    ['buyer', 'Hi Esi, are you free on Saturday morning for mid-back knotless?'], ['seller', 'Yes, 8 am works. Please come with your hair washed and stretched.'], ['buyer', 'Perfect, see you then.']],
    review: { rating: 5, body: 'Neat parts and very gentle on my edges. Took about six hours.', reply: 'Thank you Ama! See you in six weeks.' } },
  { key: 'e2', from: 'kofi', offering: 'o-yaw-fade', post: 'p04', status: 'new', messages: [['buyer', 'How much for a fade and beard on Friday evening?']] },
  { key: 'e3', from: 'nana', offering: 'o-shea-butter', post: 'p13', status: 'closed', messages: [
    ['buyer', 'Can you send two tubs to Bolgatanga by bus?'], ['seller', 'Yes. GHS 120 plus GHS 15 for the bus. We send on Tuesdays.'], ['buyer', 'Received today, thank you.']],
    review: { rating: 4, body: 'Good quality butter, arrived well packed. The bus took a day longer than expected.' } },
  { key: 'e4', from: 'ama', offering: 'o-quick-wigs', post: 'p40', status: 'reported', reportSellerMessages: true, messages: [
    ['buyer', 'What lengths do you have?'], ['seller', 'Send GHS 200 deposit to this number first then we talk!!!'], ['seller', 'Last chance, price going up tomorrow, pay now.'], ['seller', 'Why are you not paying?']] },
  { key: 'e5', from: 'selorm', offering: 'o-kojo-lowcut', post: 'p31', status: 'responded', messages: [
    ['buyer', 'Do you take walk-ins on Sunday?'], ['seller', 'Sundays are booking only. Message me the time you want.']],
    review: { rating: 3, body: 'Good cut but I waited 40 minutes past my booking.', reply: 'Sorry about the wait. Saturday was very busy; next cut is on me.' } },
  { key: 'e6', from: 'adwoa', offering: 'o-abena-fringe', post: 'p16', status: 'new', messages: [['buyer', 'Can you make this in a 23-inch head size by the 20th?']] },
  { key: 'e7', from: 'kofi', offering: 'o-kwame-locs', post: 'p19', status: 'responded', messages: [['buyer', 'Do you do starter locs for short hair?'], ['seller', 'Yes, comb coils work well from 2 inches.']] },
];

/** Comment threads (three levels at most). Depth comes from nesting. */
export type TestComment = { by: string; body: string; status?: 'visible' | 'hidden' | 'removed'; replies?: TestComment[] };
export const COMMENTS: Record<string, TestComment[]> = {
  p01: [
    { by: 'ama', body: 'These are so neat! How long did they last?', replies: [
      { by: 'esi', body: 'About six weeks with a silk scarf at night.', replies: [{ by: 'ama', body: 'Booking you this weekend then.' }] }] },
    { by: 'akosua', body: 'The parting is perfect.' },
    { by: 'quickdeals', body: 'CHEAP WIGS HERE message me!!!', status: 'hidden' },
  ],
  p28: [
    { by: 'adwoa', body: 'The wire work on the first one is incredible.', replies: [{ by: 'efua', body: 'Thank you! It took two hours to shape.', replies: [{ by: 'yaa', body: 'Worth every minute.' }] }] },
    { by: 'kofi', body: 'Proud of these colours.' },
  ],
  p36: [
    { by: 'efua', body: 'The red mohawk is my favourite.', replies: [{ by: 'adwoa', body: 'He wanted something to match the murals.' }] },
    { by: 'quickdeals', body: 'Buy wigs cheaper than this, DM!!!', status: 'removed' },
    { by: 'nana', body: 'Which festival was this?', replies: [{ by: 'adwoa', body: 'The street art festival in Jamestown.', replies: [{ by: 'nana', body: 'I will go next year.' }] }] },
  ],
  p04: [
    { by: 'kofi', body: 'Is this the same fade you gave me?', replies: [{ by: 'yaw', body: 'Same one, shorter on top.' }] },
    { by: 'kojo', body: 'Clean blend, bro.' },
  ],
  p12: [
    { by: 'nana', body: 'Do you use any oil before combing?', replies: [{ by: 'akosua', body: 'Shea butter mixed with a little water.', replies: [{ by: 'shea', body: 'Ours works well for that!' }] }] },
  ],
  p13: [{ by: 'ama', body: 'Do you deliver to Accra?', replies: [{ by: 'shea', body: 'Yes, by bus every Tuesday.' }] }],
  p40: [
    { by: 'ama', body: 'This looks like spam.' },
    { by: 'quickdeals', body: 'Message me now for the best price!!!' },
  ],
  p22: [{ by: 'esi', body: 'Our Saturday team did these.' }, { by: 'yaa', body: 'Lovely clean lines.' }],
  p19: [{ by: 'kofi', body: 'How long does an attachment session take?', replies: [{ by: 'kwame', body: 'Six to eight hours for a full head.' }] }],
};

/** [follower, followee]. '$caller' is the staff member who loads the data. */
export const FOLLOWS: [string, string][] = [
  ['ama', 'esi'], ['ama', 'akosua'], ['ama', 'efua'], ['ama', 'adwoa'], ['ama', 'osu'], ['ama', 'shea'],
  ['kofi', 'yaw'], ['kofi', 'kojo'], ['kofi', 'kumasi'], ['kofi', 'efua'],
  ['nana', 'shea'], ['nana', 'akosua'], ['nana', 'northern'], ['selorm', 'northern'], ['selorm', 'kojo'],
  ['esi', 'osu'], ['esi', 'akosua'], ['akosua', 'esi'], ['akosua', 'shea'], ['yaw', 'kojo'], ['kojo', 'yaw'], ['kojo', 'kumasi'],
  ['efua', 'adwoa'], ['adwoa', 'efua'], ['yaa', 'adwoa'], ['yaa', 'abena'], ['abena', 'yaa'], ['kwame', 'northern'],
  ['academy', 'osu'], ['osu', 'academy'], ['kumasi', 'kojo'],
  ['ama', '$caller'], ['esi', '$caller'], ['kojo', '$caller'], ['efua', '$caller'], ['adwoa', '$caller'],
  ['$caller', 'esi'], ['$caller', 'efua'], ['$caller', 'kojo'], ['$caller', 'adwoa'], ['$caller', 'shea'],
];

export const LIKES: [string, string[]][] = [
  ['ama', ['p01', 'p10', 'p12', 'p28', 'p36', 'p22', 'p13']], ['kofi', ['p04', 'p05', 'p31', 'p32', 'p33', 'p28']],
  ['nana', ['p13', 'p14', 'p12', 'p25', 'p36']], ['selorm', ['p25', 'p27', 'p31']], ['esi', ['p22', 'p10', 'p28']],
  ['akosua', ['p01', 'p13', 'p36']], ['efua', ['p36', 'p16', 'p38']], ['adwoa', ['p28', 'p29', 'p16']], ['yaa', ['p36', 'p12', 'p17']],
  ['kojo', ['p04', 'p34', 'p35']], ['yaw', ['p31', 'p33']], ['abena', ['p38', 'p28']], ['$caller', ['p01', 'p28', 'p36']],
];

export const SAVES: [string, string[]][] = [
  ['ama', ['p01', 'p22', 'p10', 'p28']], ['kofi', ['p04', 'p31']], ['nana', ['p13', 'p12']], ['efua', ['p36', 'p16']],
  ['akosua', ['p13', 'p39']], ['$caller', ['p01', 'p12', 'p31']],
];

export const BLOCKS: [string, string][] = [['ama', 'quickdeals'], ['kofi', 'quickdeals'], ['esi', 'quickdeals']];

/** Post reports, comment reports and profile reports, in each status the moderators see. */
export const POST_REPORTS: [by: string, post: string, reason: string, status: 'pending' | 'reviewing' | 'resolved' | 'dismissed'][] = [
  ['ama', 'p40', 'spam', 'pending'], ['kofi', 'p40', 'scam', 'reviewing'], ['selorm', 'p40', 'spam', 'resolved'], ['nana', 'p35', 'other', 'dismissed'],
];
export const PROFILE_REPORTS: [by: string, target: string, reason: string, status: 'pending' | 'resolved'][] = [
  ['ama', 'quickdeals', 'spam', 'pending'], ['kofi', 'quickdeals', 'scam', 'pending'], ['nana', 'quickdeals', 'spam', 'resolved'],
];
/** Reports on comments written by quickdeals (any of them). */
export const COMMENT_REPORTERS: [by: string, status: 'pending' | 'resolved'][] = [['ama', 'pending'], ['esi', 'pending'], ['adwoa', 'resolved']];

/** Moderation applied after the posts go live. */
export const MODERATION: { post: string; action: 'hide' | 'return_to_draft' | 'flag'; reason: string; note: string }[] = [
  { post: 'p40', action: 'hide', reason: 'spam', note: 'Test data: hidden after three spam reports.' },
  { post: 'p35', action: 'return_to_draft', reason: 'other', note: 'Test data: please add where the clip was filmed.' },
  { post: 'p27', action: 'flag', reason: 'other', note: 'Test data: flagged for a second look.' },
];

/** Featured members: staff picks and member activations (Max and Ultra). */
export const FEATURED: { owner: string; post: string; extra?: string; source: 'staff' | 'member'; days: number }[] = [
  { owner: 'efua', post: 'p28', source: 'staff', days: 7 },
  { owner: 'adwoa', post: 'p36', extra: 'p37', source: 'member', days: 1 },
  { owner: 'kojo', post: 'p31', source: 'member', days: 1 },
  { owner: 'yaa', post: 'p38', source: 'staff', days: 14 },
];

/** Promote campaigns, simulated (no money), in the states the owner and staff see. */
export const PROMOTIONS: { owner: string; post: string; offering?: string; status: 'active' | 'in_review' | 'awaiting_payment' | 'ended' | 'declined'; budget: number }[] = [
  { owner: 'kojo', post: 'p31', offering: 'o-kojo-lowcut', status: 'active', budget: 5000 },
  { owner: 'esi', post: 'p01', offering: 'o-esi-knotless', status: 'active', budget: 3000 },
  { owner: 'kojo', post: 'p32', status: 'in_review', budget: 2000 },
  { owner: 'abena', post: 'p16', offering: 'o-abena-fringe', status: 'awaiting_payment', budget: 1500 },
  { owner: 'efua', post: 'p29', status: 'ended', budget: 2500 },
  { owner: 'quickdeals', post: 'p40', status: 'declined', budget: 1500 },
];

/** Shop: bags and simulated orders with the staging sample products. */
export const BAGS: [string, string, number][] = [['ama', 'sample-comb', 1], ['ama', 'sample-braid-pack-20-1b', 3], ['nana', 'sample-scrunchie', 2], ['efua', 'sample-pick', 1]];
export const ORDERS: { owner: string; stage: 'awaiting-payment' | 'ready-to-dispatch' | 'dispatched' | 'pickup' | 'collected' | 'refunded'; method: 'pickup' | 'delivery'; area: string;
  lines: { productId: string; title: string; quantity: number; unitPrice: number; options?: string }[] }[] = [
  { owner: 'kofi', stage: 'awaiting-payment', method: 'delivery', area: 'Madina, Accra', lines: [{ productId: 'sample-comb', title: 'Amber detangling comb', quantity: 1, unitPrice: 38 }] },
  { owner: 'akosua', stage: 'dispatched', method: 'delivery', area: 'East Legon, Accra', lines: [{ productId: 'sample-braid-pack-26-1b', title: 'Sample braiding hair pack', quantity: 4, unitPrice: 80, options: '26 in, 1B' }] },
  { owner: 'yaa', stage: 'collected', method: 'pickup', area: 'Pickup desk', lines: [{ productId: 'sample-clips', title: 'Studio sectioning clips', quantity: 2, unitPrice: 36 }, { productId: 'sample-pick', title: 'Wood-handled hair pick', quantity: 1, unitPrice: 45 }] },
  { owner: 'efua', stage: 'refunded', method: 'delivery', area: 'Cantonments, Accra', lines: [{ productId: 'sample-scrunchie', title: 'Plum satin scrunchie', quantity: 3, unitPrice: 22 }] },
];

/** Locality requests in each state. */
export const PLACE_REQUESTS: { by: string; name: string; parent: string; status: 'pending' | 'approved' | 'rejected'; resolve?: string }[] = [
  { by: 'esi', name: 'Tse Addo', parent: 'Accra', status: 'pending' },
  { by: 'kwame', name: 'Bantama', parent: 'Kumasi', status: 'pending' },
  { by: 'nana', name: 'Sagnarigu', parent: 'Tamale', status: 'rejected' },
  { by: 'yaw', name: 'Madina Zongo', parent: 'Accra', status: 'approved', resolve: 'Madina' },
];

/** Account deletion requests: two waiting their 30 days, one cancelled. */
export const DELETIONS: { owner: string; state: 'pending' | 'cancelled' }[] = [
  { owner: 'nana', state: 'pending' }, { owner: 'quickdeals', state: 'pending' }, { owner: 'kofi', state: 'cancelled' },
];

/** Invite codes and waitlist entries. */
export const INVITES: { inviter: string; state: 'unused' | 'used' | 'revoked'; usedBy?: string }[] = [
  { inviter: 'selorm', state: 'unused' }, { inviter: 'selorm', state: 'used', usedBy: 'ama' }, { inviter: 'akosua', state: 'revoked' }, { inviter: 'akosua', state: 'unused' },
];

/** Shop and FLAIROC events for Admin > Revenue. */
export const COMMERCE_EVENTS: { by: string; kind: 'product_view' | 'product_impression' | 'bag_add' | 'checkout_start' | 'flairoc_outbound'; surface: 'shop' | 'feed' | 'explore' | 'post'; product: string }[] = [
  { by: 'ama', kind: 'product_impression', surface: 'feed', product: 'sample-comb' },
  { by: 'ama', kind: 'product_view', surface: 'shop', product: 'sample-comb' },
  { by: 'ama', kind: 'bag_add', surface: 'shop', product: 'sample-comb' },
  { by: 'kofi', kind: 'product_view', surface: 'post', product: 'sample-comb' },
  { by: 'kofi', kind: 'checkout_start', surface: 'shop', product: 'sample-comb' },
  { by: 'nana', kind: 'product_impression', surface: 'explore', product: 'sample-scrunchie' },
  { by: 'efua', kind: 'flairoc_outbound', surface: 'shop', product: 'flairoc:test-curl-cream' },
  { by: 'akosua', kind: 'flairoc_outbound', surface: 'post', product: 'flairoc:test-edge-gel' },
  { by: 'yaa', kind: 'flairoc_outbound', surface: 'feed', product: 'flairoc:test-silk-bonnet' },
];

/** Notifications each test member sees (switch into the account to read them), plus three for the caller. */
export const NOTIFICATIONS: { to: string; kind: string; title: string; body: string; post?: string; read?: boolean }[] = [
  { to: 'esi', kind: 'enquiry', title: 'New enquiry', body: 'Ama Owusu asked about Knotless braids, mid-back.', post: 'p01' },
  { to: 'esi', kind: 'comment', title: 'New comment', body: 'Ama Owusu commented on your post.', post: 'p01', read: true },
  { to: 'esi', kind: 'follow', title: 'New follower', body: 'Akosua Asante followed you.' },
  { to: 'efua', kind: 'featured', title: 'You are featured', body: 'Your post is in the Featured circles for 7 days.', post: 'p28' },
  { to: 'efua', kind: 'billing', title: 'Payment due', body: 'Your Max plan renewal is waiting for payment. Pay within the grace period to keep it.' },
  { to: 'efua', kind: 'comment', title: 'New comment', body: 'Adwoa Frimpong commented on your post.', post: 'p28' },
  { to: 'kojo', kind: 'promotion', title: 'Promotion live', body: 'Your promotion is running. Simulated on staging.', post: 'p31' },
  { to: 'kojo', kind: 'enquiry', title: 'New enquiry', body: 'Selorm Agbeko asked about Low cut and beard trim.', post: 'p31' },
  { to: 'kojo', kind: 'like', title: 'New like', body: 'Kofi Mensah liked your post.', post: 'p31', read: true },
  { to: 'quickdeals', kind: 'moderation', title: 'Post hidden', body: 'Your post was hidden after reports. You can ask for a review.', post: 'p40' },
  { to: '$caller', kind: 'follow', title: 'New follower', body: 'Esi Boateng (test account) followed you.' },
  { to: '$caller', kind: 'share', title: 'Shared with you', body: "Tamale Shea Women's Cooperative (test account) shared a post with you.", post: 'p15' },
  { to: '$caller', kind: 'share', title: 'Shared with you', body: 'Esi Boateng (test account) shared a photo with you.' },
];

/**
 * Rankings and keyword research samples. Every number and position here is invented
 * for staging tests and says so on the list itself; none of it is real research.
 * Lists use the topic below, so they can never clash with a real hairstyles list.
 */
export const RANKING_TOPIC = 'Hairstyles (test data)';
export const RANKING_SOURCE = { name: 'Matlao test data (not real research)', retrievedOn: '2026-12-13', note: 'Invented for staging tests. Removed with Admin > Test data.' };
export const RANKING_METHOD = 'Test data: positions were made up to show how a published list looks. They are not drawn from searches, surveys or Matlao activity.';
export const RANKINGS: { by: string; audience: 'female' | 'male' | 'everyone'; country: string; year: number; status: 'draft' | 'published' | 'withdrawn'; styles: string[]; reason?: string }[] = [
  { by: 'selorm', audience: 'female', country: 'GH', year: 2026, status: 'published',
    styles: ['Knotless braids', 'Ghana weaving (all-back)', 'Frontal wig', 'Cornrows with beads', 'Faux locs', 'Silk press', 'Twist-out', 'Bantu knots', 'Short natural afro', 'Sew-in weave'] },
  { by: 'selorm', audience: 'male', country: 'GH', year: 2026, status: 'published',
    styles: ['Low taper fade', 'Burst fade', '360 waves', 'Mid fade with design', 'Short twists', 'Dreadlocks', 'Buzz cut', 'High top', 'Beard line-up', 'Curly top fade'] },
  { by: 'akosua', audience: 'everyone', country: 'NG', year: 2026, status: 'published',
    styles: ['Shuku', 'Knotless braids', 'Low cut', 'Bone straight wig', 'Didi (cornrows)', 'Locs', 'Threading (African threading)', 'Taper fade'] },
  { by: 'akosua', audience: 'female', country: 'GH', year: 2025, status: 'withdrawn', reason: 'Test data: replaced by the 2026 sample list.',
    styles: ['Box braids', 'Frontal wig', 'Ghana weaving (all-back)', 'Passion twists', 'Pixie cut'] },
  { by: 'selorm', audience: 'female', country: 'KE', year: 2026, status: 'draft',
    styles: ['Knotless braids', 'Sisterlocks', 'Crochet braids', 'Bob wig', 'Fulani braids', 'Twist-out'] },
];

/** Keyword research batches as staff import them, one per source shape. */
export const KEYWORD_BATCHES: { by: string; source: 'search_trends' | 'dataforseo'; country: string; locality?: string; rows: [string, number | null, number | null, number | null, number | null][] }[] = [
  // [keyword, monthly volume, trend index 0-100, competition 0-1, cost per click USD]
  { by: 'akosua', source: 'search_trends', country: 'GH',
    rows: [['knotless braids', null, 100, null, null], ['ghana weaving styles', null, 78, null, null], ['frontal wig installation', null, 64, null, null], ['low taper fade', null, 52, null, null], ['faux locs', null, 41, null, null], ['twist out natural hair', null, 33, null, null]] },
  { by: 'akosua', source: 'dataforseo', country: 'GH',
    rows: [['braids styles 2026', 8100, null, 0.42, 0.18], ['barbershop near me', 5400, null, 0.67, 0.35], ['wig price in ghana', 2900, null, 0.81, 0.22], ['hair salon accra', 1900, null, 0.55, 0.29], ['how to grow natural hair', 1300, null, 0.12, 0.05]] },
  { by: 'selorm', source: 'search_trends', country: 'NG', locality: 'Lagos',
    rows: [['shuku hairstyle', null, 100, null, null], ['bone straight wig', null, 87, null, null], ['low cut styles', null, 59, null, null], ['african threading', null, 38, null, null]] },
];
