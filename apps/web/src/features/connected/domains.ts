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
 * The style a creator picks in Studio (M-105), the same list the server keeps. Feed and
 * Explore filter by it (M-146). Posts without a style show only under "All styles".
 */
export const styleCategories = ["Braids", "Natural", "Cuts", "Locs", "Silk press", "Colour", "Wigs", "Hair care"] as const;
export const allStyles = "All styles";
export const topicStyles = [allStyles, ...styleCategories] as const;
export const topicTags = ["updo", "curls", "knotless"] as const;
