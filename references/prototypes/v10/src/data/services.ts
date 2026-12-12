// Public read model for one service from the provider catalogue.
export type ServiceOffer = {
  id: string;
  title: string;
  maker: string;
  makerSlug: string;
  serviceArea: string;
  country: string;
  price: number;
  currency: string;
  durationMinutes: number;
  category: string;
};

type PostServiceAttachment = {
  lookSlug: string;
  offerId: string;
  relation: "original" | "alternative";
};

export type AttachedServices = {
  original: ServiceOffer | null;
  alternatives: ServiceOffer[];
};

export const serviceOffers: ServiceOffer[] = [
  {
    id: "ama-braids-01",
    title: "Soft knotless braids",
    maker: "Ama Mensah",
    makerSlug: "ama-mensah",
    serviceArea: "Osu",
    country: "Ghana",
    price: 320,
    currency: "GHS",
    durationMinutes: 240,
    category: "Braids",
  },
  {
    id: "esi-cornrows-01",
    title: "Contour cornrows",
    maker: "Esi Owusu",
    makerSlug: "esi-owusu",
    serviceArea: "Spintex",
    country: "Ghana",
    price: 250,
    currency: "GHS",
    durationMinutes: 180,
    category: "Braids",
  },
  {
    id: "naa-natural-01",
    title: "Sculpted coil styling",
    maker: "Naa Adjei",
    makerSlug: "naa-adjei",
    serviceArea: "East Legon",
    country: "Ghana",
    price: 180,
    currency: "GHS",
    durationMinutes: 90,
    category: "Natural",
  },
  {
    id: "kojo-cut-01",
    title: "Low taper cut",
    maker: "Kojo Asare",
    makerSlug: "kojo-asare",
    serviceArea: "Adabraka",
    country: "Ghana",
    price: 90,
    currency: "GHS",
    durationMinutes: 45,
    category: "Cuts",
  },
  {
    id: "naa-locs-01",
    title: "Copper loc styling",
    maker: "Naa Adjei",
    makerSlug: "naa-adjei",
    serviceArea: "East Legon",
    country: "Ghana",
    price: 280,
    currency: "GHS",
    durationMinutes: 150,
    category: "Locs",
  },
  {
    id: "esi-knotless-01",
    title: "Knotless braid installation",
    maker: "Esi Owusu",
    makerSlug: "esi-owusu",
    serviceArea: "Spintex",
    country: "Ghana",
    price: 300,
    currency: "GHS",
    durationMinutes: 210,
    category: "Braids",
  },
  {
    id: "ama-cornrows-01",
    title: "Curved cornrow styling",
    maker: "Ama Mensah",
    makerSlug: "ama-mensah",
    serviceArea: "Osu",
    country: "Ghana",
    price: 240,
    currency: "GHS",
    durationMinutes: 150,
    category: "Braids",
  },
  // Available in the service catalogue, with no relationship to any demo post.
  {
    id: "esi-braids-02",
    title: "Braid refresh",
    maker: "Esi Owusu",
    makerSlug: "esi-owusu",
    serviceArea: "Spintex",
    country: "Ghana",
    price: 150,
    currency: "GHS",
    durationMinutes: 90,
    category: "Braids",
  },
];

// Sample relationships stand in for the Hair API's published attachment projection.
// The server must authorize paid attachments before they enter that projection.
const attachments: PostServiceAttachment[] = [
  {
    lookSlug: "soft-knotless-braids",
    offerId: "ama-braids-01",
    relation: "original",
  },
  {
    lookSlug: "soft-knotless-braids",
    offerId: "esi-knotless-01",
    relation: "alternative",
  },
  {
    lookSlug: "contour-cornrows",
    offerId: "esi-cornrows-01",
    relation: "original",
  },
  {
    lookSlug: "contour-cornrows",
    offerId: "ama-cornrows-01",
    relation: "alternative",
  },
  {
    lookSlug: "sculpted-coils",
    offerId: "naa-natural-01",
    relation: "original",
  },
  { lookSlug: "low-taper-fade", offerId: "kojo-cut-01", relation: "original" },
  { lookSlug: "copper-locs", offerId: "naa-locs-01", relation: "original" },
];

const offersById = new Map(serviceOffers.map((offer) => [offer.id, offer]));

export function getAttachedServices(lookSlug: string): AttachedServices {
  const result: AttachedServices = { original: null, alternatives: [] };
  for (const attachment of attachments) {
    if (attachment.lookSlug !== lookSlug) continue;
    const offer = offersById.get(attachment.offerId);
    if (!offer) continue;
    if (attachment.relation === "original") result.original = offer;
    else result.alternatives.push(offer);
  }
  return result;
}
