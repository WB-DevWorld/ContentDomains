/** Reference content fields. Only Hair is open for publishing. */
export const feedDomains = [
  { id: "hair", name: "Hair" },
  { id: "tailoring", name: "Tailoring & fashion" },
  { id: "nails", name: "Nails" },
  { id: "makeup", name: "Makeup" },
  { id: "event-styling", name: "Event styling" },
  { id: "cakes", name: "Cakes & celebration desserts" },
  { id: "photo-video", name: "Photography & video" },
  { id: "interior-styling", name: "Interior styling" },
  { id: "furniture", name: "Furniture & joinery" },
  { id: "architecture", name: "Residential architecture" },
  { id: "interior-finishes", name: "Interior finishes" },
  { id: "outdoor-fabrication", name: "Gates, metalwork & compounds" },
  { id: "gifts", name: "Gifts & floristry" },
  { id: "occasion-design", name: "Occasion graphic design" },
  { id: "brand-design", name: "Brands, packaging & signage" },
  { id: "catering", name: "Food & catering" },
  { id: "accessories", name: "Beads, jewellery & footwear" },
  { id: "commercial-spaces", name: "Commercial spaces" },
  { id: "experiences", name: "Experiences & venues" },
  { id: "technology", name: "Technology & AV setups" },
] as const;

/**
 * No post carries a style classification yet, so the style chips and the Style select are
 * hidden rather than shown disabled (launch fix, 13 December 2026). Turn this on when posts
 * are classified and the chips filter for real; the hashtag chips are unaffected.
 */
export const styleClassificationAvailable: boolean = false;
export const topicStyles = ["All styles", "Braids", "Cuts", "Natural", "Twists"] as const;
export const topicTags = ["updo", "curls", "knotless"] as const;
