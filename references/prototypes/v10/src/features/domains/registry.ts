export const domainFamilies = [
  "Beauty & style",
  "Celebrations",
  "Homes & spaces",
  "Design & business",
  "Experiences",
  "Technology",
] as const;

export type DomainFamily = (typeof domainFamilies)[number];
export type ContentDomain = {
  id: string;
  name: string;
  family: DomainFamily;
  summary: string;
  examples: readonly string[];
  searchIdeas: readonly string[];
  aliases: readonly string[];
  nextAction: string;
  rationale: string;
  priority: number;
  readiness: "preview" | "proposed";
};

// Rollout recommendations, not a measured keyword-volume ranking. Hair alone
// is available for publishing. Occasions remain searchable across domains.
export const contentDomains: readonly ContentDomain[] = [
  {
    id: "hair", name: "Hair", family: "Beauty & style", priority: 1, readiness: "preview",
    summary: "Braids, curls, cuts and everything that makes a look your own.",
    examples: ["Braids & cornrows", "Natural hair & locs", "Barbering & wigs"],
    searchIdeas: ["knotless braids", "Ghana weaving styles", "low fade haircut"],
    aliases: ["hairstyles", "salon", "barber", "hairdresser", "wigs", "frontal", "bridal", "wedding"],
    nextAction: "Save an idea, join the conversation or ask about a service.",
    rationale: "The first community, with the existing creator and local-service journey ready to explore.",
  },
  {
    id: "tailoring", name: "Tailoring & fashion", family: "Beauty & style", priority: 2, readiness: "proposed",
    summary: "Turn a fabric, a reference and an occasion into something made for you.",
    examples: ["Kente & African print", "Bespoke dresses & suits", "Uniforms & group clothing"],
    searchIdeas: ["kente engagement styles", "African print styles for ladies", "church choir uniform styles"],
    aliases: ["Ankara", "GTP", "Woodin", "ATL", "fugu", "smock", "batakari", "seamstress", "Friday wear", "funeral", "wedding", "graduation", "church", "leavers jersey"],
    nextAction: "Ask a tailor for a quotation and fitting.",
    rationale: "A close match for the existing reference-to-local-maker journey, including custom and group orders.",
  },
  {
    id: "nails", name: "Nails", family: "Beauty & style", priority: 3, readiness: "proposed",
    summary: "A small canvas for colour, shape and a little extra personality.",
    examples: ["Gel & acrylic designs", "Nail shapes & finishes", "Bridal & everyday sets"],
    searchIdeas: ["short acrylic nail designs", "French tip nails", "bridal nail ideas"],
    aliases: ["manicure", "pedicure", "nail art", "wedding", "birthday", "graduation"],
    nextAction: "Choose a reference and ask a nail artist.",
    rationale: "Shares beauty audiences and repeat service visits with Hair, with distinct visual filters.",
  },
  {
    id: "makeup", name: "Makeup", family: "Beauty & style", priority: 4, readiness: "proposed",
    summary: "Find the glow, detail and finishing touch that feel right for you.",
    examples: ["Soft & full glam", "Bridal makeup", "Lashes & brows"],
    searchIdeas: ["soft glam makeup", "Ghanaian bridal makeup", "natural brow styles"],
    aliases: ["beauty", "make up", "mua", "lashes", "eyebrows", "wedding", "graduation", "photoshoot"],
    nextAction: "Discuss your chosen look with a makeup artist.",
    rationale: "Uses creator portfolios and occasion planning while serving the same early beauty community.",
  },
  {
    id: "event-styling", name: "Event styling", family: "Celebrations", priority: 5, readiness: "proposed",
    summary: "Bring people together in a setting worth remembering.",
    examples: ["Traditional ceremonies", "Tables & backdrops", "Birthday & family setups"],
    searchIdeas: ["Ghana traditional wedding decor", "birthday backdrop ideas", "engagement list wrapping"],
    aliases: ["wedding", "funeral", "graduation", "church", "party", "outdooring", "naming ceremony", "knocking", "dowry", "balloons", "canopy"],
    nextAction: "Share a brief and ask decorators about the date and venue.",
    rationale: "Extends appearance planning into coordinated occasions, with several complementary local providers.",
  },
  {
    id: "cakes", name: "Cakes & celebration desserts", family: "Celebrations", priority: 6, readiness: "proposed",
    summary: "Choose the shape, colours and tiny details for the centre of the table.",
    examples: ["Birthday & wedding cakes", "Bento cakes & cupcakes", "Dessert table styling"],
    searchIdeas: ["birthday cake designs", "wedding cake styles Ghana", "bento cake ideas"],
    aliases: ["baker", "bakery", "anniversary", "graduation", "engagement", "christening", "kente cake"],
    nextAction: "Request a custom order with size, date and delivery details.",
    rationale: "A clear image-to-custom-order journey where size, lead time and delivery make the reference actionable.",
  },
  {
    id: "photo-video", name: "Photography & video", family: "Celebrations", priority: 7, readiness: "proposed",
    summary: "A pose, a setting or a story you would love to capture.",
    examples: ["Portrait & graduation shoots", "Family & maternity concepts", "Product & event video"],
    searchIdeas: ["graduation photoshoot ideas", "birthday photoshoot poses", "product photography ideas"],
    aliases: ["photographer", "videographer", "wedding", "funeral", "couple", "baby", "pose", "studio", "reels"],
    nextAction: "Build a shoot brief and enquire about a photographer.",
    rationale: "Supports the same occasions and creators, with portfolio-led commissions and a defined shoot date.",
  },
  {
    id: "interior-styling", name: "Interior styling", family: "Homes & spaces", priority: 8, readiness: "proposed",
    summary: "Make a room work beautifully for the way you actually live.",
    examples: ["Single-room makeovers", "Hostel & rental rooms", "Curtains, colour & layout"],
    searchIdeas: ["single room decoration Ghana", "hostel room ideas", "chamber and hall furnishing"],
    aliases: ["interiors", "home decor", "bedsitter", "apartment", "bedroom", "living room", "budget", "organization"],
    nextAction: "Save a room plan and source pieces or help within your budget.",
    rationale: "Makes global inspiration useful through real room dimensions, rental constraints and local budgets.",
  },
  {
    id: "furniture", name: "Furniture & joinery", family: "Homes & spaces", priority: 9, readiness: "proposed",
    summary: "From a favourite chair to a wardrobe made to fit your space.",
    examples: ["Beds, sofas & tables", "Cabinets & wardrobes", "Upholstery & restoration"],
    searchIdeas: ["modern sofa designs", "wardrobe designs Ghana", "custom TV stand designs"],
    aliases: ["carpenter", "woodwork", "joiner", "cabinet", "upholsterer", "restoration", "kitchen cabinets"],
    nextAction: "Request a made-to-measure quotation with materials and dimensions.",
    rationale: "Connects visible craftsmanship with higher-value work that needs a specification and quotation.",
  },
  {
    id: "architecture", name: "Residential architecture", family: "Homes & spaces", priority: 10, readiness: "proposed",
    summary: "Explore the shape and possibilities of a place you could call home.",
    examples: ["House plans & layouts", "Facades & roof forms", "Extensions & courtyards"],
    searchIdeas: ["two bedroom house plans Ghana", "modern house designs", "chamber and hall plans"],
    aliases: ["architect", "bungalow", "self contain", "self-contained", "floor plan", "building", "residential"],
    nextAction: "Discuss the reference and site requirements with a qualified designer.",
    rationale: "Visually dependent project planning, with professional feasibility checks before an idea becomes a build.",
  },
  {
    id: "interior-finishes", name: "Interior finishes", family: "Homes & spaces", priority: 11, readiness: "proposed",
    summary: "The ceilings, surfaces and light that bring a room together.",
    examples: ["POP ceilings & lighting", "Tiles & wall panels", "Paint & decorative finishes"],
    searchIdeas: ["POP ceiling designs", "TV wall panel designs Ghana", "house paint colour combinations"],
    aliases: ["tiler", "painter", "screeding", "PVC", "plaster", "ceiling", "chandelier", "flooring"],
    nextAction: "Ask a finishing specialist to assess the space and quote.",
    rationale: "A recurring set of visual decisions during construction and renovation, served by distinct trades.",
  },
  {
    id: "outdoor-fabrication", name: "Gates, metalwork & compounds", family: "Homes & spaces", priority: 12, readiness: "proposed",
    summary: "Make the entrance and outdoor details part of the whole design.",
    examples: ["Gates, fences & railings", "Window grilles & carports", "Paving & outdoor details"],
    searchIdeas: ["sliding gate designs Ghana", "window burglar proof designs", "compound paving patterns"],
    aliases: ["welder", "metal fabrication", "compound", "handrail", "balustrade", "aluminium", "pavement blocks", "security grille"],
    nextAction: "Arrange a site measurement and fabrication quotation.",
    rationale: "Turns a visual reference into locally measured work; installation and material suitability matter.",
  },
  {
    id: "gifts", name: "Gifts & floristry", family: "Celebrations", priority: 13, readiness: "proposed",
    summary: "Something thoughtful, personal and beautifully put together.",
    examples: ["Bouquets & hampers", "Personalized keepsakes", "Surprise packages"],
    searchIdeas: ["money bouquet designs Ghana", "birthday surprise packages", "personalized gift ideas"],
    aliases: ["flowers", "florist", "gift wrapping", "Valentine", "Mother's Day", "Father's Day", "graduation", "anniversary", "funeral wreath"],
    nextAction: "Personalize a gift and confirm its delivery date and place.",
    rationale: "Connects a reference directly to a custom order, including gifts commissioned from abroad.",
  },
  {
    id: "occasion-design", name: "Occasion graphic design", family: "Design & business", priority: 14, readiness: "proposed",
    summary: "Tell people what is happening, or honour someone who matters.",
    examples: ["Invitations & birthday graphics", "Church flyers & programmes", "Funeral posters & brochures"],
    searchIdeas: ["funeral poster designs Ghana", "church programme flyer", "birthday invitation design"],
    aliases: ["funeral", "wedding", "graduation", "church", "obituary", "one week", "one-week", "memorial", "WhatsApp status", "greeting", "watchnight", "Eid"],
    nextAction: "Personalize a design or commission digital and print editions.",
    rationale: "Frequent family and institutional communication creates a separate digital-to-print journey.",
  },
  {
    id: "brand-design", name: "Brands, packaging & signage", family: "Design & business", priority: 15, readiness: "proposed",
    summary: "Give a business a look people recognize and remember.",
    examples: ["Logos & business identity", "Labels, boxes & bags", "Signs & product displays"],
    searchIdeas: ["small business packaging ideas", "sobolo label design", "shop sign designs Ghana"],
    aliases: ["branding", "graphic design", "printing", "stickers", "business cards", "shea butter", "MoMo", "catalogue", "product packaging"],
    nextAction: "Brief a designer and request production quantities and pricing.",
    rationale: "Brings recurring business design work, print fulfilment and packaging suppliers into one visual journey.",
  },
  {
    id: "catering", name: "Food & catering", family: "Celebrations", priority: 16, readiness: "proposed",
    summary: "From a familiar dish to a beautiful spread for everyone at the table.",
    examples: ["Ghanaian dishes & recipes", "Buffets, small chops & platters", "Drinks & serving displays"],
    searchIdeas: ["Ghana buffet setup", "small chops presentation", "waakye presentation ideas"],
    aliases: ["food", "caterer", "wedding", "funeral", "graduation", "party", "jollof", "bofrot", "sobolo", "asaana", "grazing table", "recipe", "recipes", "cooking", "menu"],
    nextAction: "Save a recipe, plan a menu or request a catering quotation.",
    rationale: "Links event inspiration with a concrete catering brief while keeping recipes and paid service intent distinct.",
  },
  {
    id: "accessories", name: "Beads, jewellery & footwear", family: "Beauty & style", priority: 17, readiness: "proposed",
    summary: "Finish a look with a piece that carries its own character.",
    examples: ["Krobo beads & jewellery", "Ahenema & leather footwear", "Bags, fans & accessories"],
    searchIdeas: ["waist bead styles Ghana", "Ahenema sandals designs", "Ghana engagement beads"],
    aliases: ["Krobo", "cowrie", "Adinkra", "jewelry", "jeweller", "sandals", "slippers", "handmade", "beaded bag", "wedding", "funeral", "church"],
    nextAction: "Find a piece to buy or commission an artisan.",
    rationale: "Adds locally made products and personalization to the same fashion and occasion discovery journey.",
  },
  {
    id: "commercial-spaces", name: "Commercial spaces", family: "Design & business", priority: 18, readiness: "proposed",
    summary: "Imagine a shop, salon or workspace ready to welcome people in.",
    examples: ["Salon & shop layouts", "Container shops & kiosks", "Cafés, offices & displays"],
    searchIdeas: ["small salon setup Ghana", "container shop designs", "provision shop arrangement"],
    aliases: ["fit-out", "fitout", "business setup", "retail", "barbershop", "pharmacy", "restaurant", "MoMo kiosk", "showroom"],
    nextAction: "Develop a layout and ask for a fit-out or equipment quotation.",
    rationale: "An inspiration-to-business-project path involving several trades, suppliers and equipment decisions.",
  },
  {
    id: "experiences", name: "Experiences & venues", family: "Experiences", priority: 19, readiness: "proposed",
    summary: "Find the feeling of a place before deciding where to spend the day.",
    examples: ["Photo spots & day trips", "Creative workshops", "Stays, picnics & venues"],
    searchIdeas: ["aesthetic places in Accra", "weekend activities Ghana", "photoshoot locations Kumasi"],
    aliases: ["Hasmia", "travel", "hangout", "beach", "date", "tourism", "resort", "hotel", "wedding venue", "outing"],
    nextAction: "Check the place, availability and provider before booking or visiting.",
    rationale: "Connects visual discovery with Hasmia's local places and experience journey without duplicating its directory.",
  },
  {
    id: "technology", name: "Technology & AV setups", family: "Technology", priority: 20, readiness: "proposed",
    summary: "Make the desk, studio or entertainment space you want to use.",
    examples: ["Desk & gaming setups", "Podcast & creator studios", "Home theatre & smart lighting"],
    searchIdeas: ["gaming setup ideas Ghana", "podcast studio setup", "home office desk setup"],
    aliases: ["CETECH", "computer", "PC build", "monitors", "audio visual", "recording", "networking", "streaming", "lighting", "church AV", "church sound system"],
    nextAction: "Identify compatible equipment and enquire about installation.",
    rationale: "A more specialized visual opportunity with a direct connection to CETECH products and technical services.",
  },
];

export const availableDomainNames = contentDomains
  .filter((domain) => domain.readiness === "preview")
  .map((domain) => domain.name);

export function normalizeDomainShortlist(raw: string): string[] {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value)
      ? [...new Set(value.filter((id): id is string =>
          typeof id === "string" && contentDomains.some((domain) => domain.id === id),
        ))]
      : [];
  } catch {
    return [];
  }
}

export function filterDomains(
  query: string,
  family: DomainFamily | "All fields" = "All fields",
  shortlist?: readonly string[],
) {
  const terms = query.trim().toLocaleLowerCase("en-GH").split(/\s+/).filter(Boolean);
  return contentDomains.filter((domain) => {
    if (family !== "All fields" && domain.family !== family) return false;
    if (shortlist && !shortlist.includes(domain.id)) return false;
    const text = [domain.name, domain.summary, ...domain.examples, ...domain.searchIdeas, ...domain.aliases]
      .join(" ").toLocaleLowerCase("en-GH");
    return terms.every((term) => text.includes(term));
  });
}
