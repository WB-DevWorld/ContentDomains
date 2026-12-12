// Fictitious editorial fixtures. Slugs are public content identities, independent of providers.
export type Look = {
  slug: string;
  title: string;
  category: string;
  maker: string;
  makerSlug: string;
  area: string;
  country: string;
  image: string;
  alt: string;
  description: string;
  tags?: string[];
  domain?: string;

  collection: string;
};
export const looks: Look[] = [
  {
    slug: "soft-knotless-braids",
    tags: ["knotless", "parting", "longbraids"],
    title: "Soft knotless braids",
    category: "Braids",
    maker: "Ama Mensah",
    makerSlug: "ama-mensah",
    area: "Osu",
    country: "Ghana",
    image: "/media/social/braid-process-1.webp",
    alt: "Long knotless braids falling over a client’s shoulder in a sunlit salon",
    description:
      "A softly parted set of knotless braids. Follow the braid from the root to see how the unadorned lengths keep the focus on the parting.",

    collection: "Braided in Osu",
  },
  {
    slug: "sculpted-coils",
    tags: ["coils", "shape", "curls"],
    title: "Sculpted coils",
    category: "Natural",
    maker: "Naa Adjei",
    makerSlug: "naa-adjei",
    area: "East Legon",
    country: "Ghana",
    image: "/media/coils.webp",
    alt: "Rounded natural coils with a sculpted silhouette",
    description:
      "A rounded silhouette that brings the natural coil pattern forward. The shape is the focal point of this portrait.",

    collection: "Texture studies",
  },
  {
    slug: "low-taper-fade",
    tags: ["lowtaper", "barbering", "sideprofile"],
    title: "The low taper",
    category: "Cuts",
    maker: "Kojo Asare",
    makerSlug: "kojo-asare",
    area: "Adabraka",
    country: "Ghana",
    image: "/media/fade.webp",
    alt: "A close view of a short textured cut with a low taper fade",
    description:
      "A close crop with a low taper around the ear and natural texture on top. The side angle shows where the change in length begins.",

    collection: "Short forms",
  },
  {
    slug: "copper-locs",
    tags: ["locs", "colour", "copper"],
    title: "Copper locs",
    category: "Locs",
    maker: "Naa Adjei",
    makerSlug: "naa-adjei",
    area: "East Legon",
    country: "Ghana",
    image: "/media/locs.webp",
    alt: "Copper-toned locs photographed in warm studio light",
    description:
      "Warm copper tones give the locs definition in the light. The photograph is a colour reference for a consultation.",

    collection: "Texture studies",
  },
  {
    slug: "contour-cornrows",
    tags: ["cornrows", "parting", "curves"],
    title: "Contour cornrows",
    category: "Braids",
    maker: "Esi Owusu",
    makerSlug: "esi-owusu",
    area: "Spintex",
    country: "Ghana",
    image: "/media/cornrows.webp",
    alt: "An intricate curved cornrow pattern viewed close up",
    description:
      "Curved rows turn with the shape of the head. The changing direction of the sections gives the look its graphic character.",

    collection: "Line by line",
  },
  {
    slug: "silk-press-bob",
    tags: ["silkpress", "bobs", "shortcuts"],
    title: "The silk-press bob",
    category: "Silk press",
    maker: "Abena Quaye",
    makerSlug: "abena-quaye",
    area: "Osu",
    country: "Ghana",
    image: "/media/bob.webp",
    alt: "Smooth silk-press bob with a clean edge",
    description:
      "A polished bob cut with an even perimeter. The smooth finish makes the outline easy to see from the side.",

    collection: "Finishing touches",
  },

  {
    slug: "bantu-knot-map",
    title: "Bantu knots from the crown",
    category: "Natural",
    maker: "Naa Adjei",
    makerSlug: "naa-adjei",
    area: "East Legon",
    country: "Ghana",
    collection: "Texture studies",
    alt: "A rear view of Bantu knots with crisp diamond-shaped parts",
    description:
      "From the crown, the parts form a series of diamonds. The knots sit at different heights as they follow the head. Save this angle if the section pattern is what caught your eye.",
    image: "/media/references/bantu-knot-map.webp",
    tags: ["bantuknots", "parting", "updo"],
  },
  {
    slug: "graphic-flat-top",
    title: "A sharp flat top",
    category: "Cuts",
    maker: "Kojo Asare",
    makerSlug: "kojo-asare",
    area: "Adabraka",
    country: "Ghana",
    collection: "Short forms",
    alt: "A flat-top haircut in profile with a squared edge and short tapered sides",
    description:
      "A straight line on top, a softer curve at the temple. Looking straight at the profile shows how much of this shape comes from leaving height at the front.",
    image: "/media/references/graphic-flat-top.webp",
    tags: ["flattop", "barbering", "sideprofile"],
  },
  {
    slug: "plum-rope-twists",
    title: "Plum rope twists",
    category: "Twists",
    maker: "Esi Owusu",
    makerSlug: "esi-owusu",
    area: "Spintex",
    country: "Ghana",
    collection: "Twist references",
    alt: "A half-up style with long, plum-coloured rope twists in the back",
    description:
      "I saved this back view for the half-up knot. Some twists wrap around the base while the rest fall down the back. Which detail would you keep, the colour or the shape?",
    image: "/media/references/plum-rope-twists.webp",
    tags: ["ropetwists", "halfup", "colour"],
  },
  {
    slug: "sculpted-finger-waves",
    title: "Sculpted finger waves",
    category: "Waves",
    maker: "Abena Quaye",
    makerSlug: "abena-quaye",
    area: "Osu",
    country: "Ghana",
    collection: "Finishing touches",
    alt: "Glossy dark finger waves on a short cut in side profile",
    description:
      "The wave runs back from the temple and changes direction above the ear. That little turn is the part I wanted to show in this reference.",
    image: "/media/references/sculpted-finger-waves.webp",
    tags: ["fingerwaves", "shortcuts", "sideprofile"],
  },
  {
    slug: "curl-burst-fade",
    title: "Curls with a burst fade",
    category: "Cuts",
    maker: "Kojo Asare",
    makerSlug: "kojo-asare",
    area: "Adabraka",
    country: "Ghana",
    collection: "Short forms",
    alt: "Short natural curls above a soft curved fade around the ear",
    description:
      "With the curls left full at the crown, the fade makes a rounded frame around the ear. A side view is my favourite way to compare these two shapes.",
    image: "/media/references/curl-burst-fade.webp",
    tags: ["burstfade", "curls", "barbering"],
  },
  {
    slug: "braided-bridal-chignon",
    title: "Braided bridal chignon",
    category: "Braids",
    maker: "Ama Mensah",
    makerSlug: "ama-mensah",
    area: "Osu",
    country: "Ghana",
    collection: "Occasion hair",
    alt: "A low braided chignon at the nape, held with a small gold floral accessory",
    description:
      "The braids gather low enough to leave the crown clear. The ornament sits just off centre. I would take this rear view along when discussing hair accessories for the day.",
    image: "/media/references/braided-bridal-chignon.webp",
    tags: ["bridalhair", "chignon", "updo"],
  },
];
export const edits = [
  {
    slug: "the-braid-edit",
    title: "The Braid Edit",
    description:
      "Sculptural cornrows and softly parted braids from makers across Accra.",
    image: "/media/hero.webp",
    items: ["contour-cornrows", "soft-knotless-braids"],
  },
  {
    slug: "texture-studies",
    title: "Texture Studies",
    description:
      "Natural coils and copper locs, collected for their shape and texture.",
    image: "/media/coils.webp",
    items: ["sculpted-coils", "copper-locs"],
  },
  {
    slug: "short-forms",
    title: "Short Forms",
    description:
      "Two interpretations of a clean outline, from a low taper to a polished bob.",
    image: "/media/fade.webp",
    items: ["low-taper-fade", "silk-press-bob"],
  },
];
export const categories = [
  "All looks",
  "Braids",
  "Natural",
  "Cuts",
  "Locs",
  "Silk press",
  "Twists",
  "Waves",
];
export const areas = Array.from(new Set(looks.map((look) => look.area))).sort();
export const makers = looks.filter(
  (item, index) =>
    looks.findIndex((other) => other.makerSlug === item.makerSlug) === index,
);
export function filterLooks(
  items: Look[],
  query: string,
  category: string,
  area: string,
) {
  const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  return items.filter((look) => {
    const words = [
      look.title,
      look.category,
      look.maker,
      look.area,
      look.country,
      "Accra",
      look.collection,
      look.domain ?? "Hair",
      ...(look.tags ?? []),
    ]
      .join(" ")
      .toLocaleLowerCase();
    return (
      (category === "All looks" || category === look.category) &&
      (!area || area === look.area) &&
      terms.every((term) =>
        term.startsWith("#")
          ? look.tags?.includes(term.slice(1)) === true
          : words.includes(term),
      )
    );
  });
}
