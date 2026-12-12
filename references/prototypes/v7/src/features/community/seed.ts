import type { Plan } from "../matlao/policy.ts";

// Administrative preview grants. No paid transactions or follower edges are generated.
const grantMix: readonly [Plan, number][] = [
  ["Basic", 12],
  ["Plus", 10],
  ["Pro", 8],
  ["Max", 6],
  ["Ultra", 4],
  ["Free", 20],
];
export const worksPerAccount = 12;
const grants = grantMix.flatMap(([plan, count]) =>
  Array<Plan>(count).fill(plan),
);
const labels = [
  ["Parting Notes", "Braids"],
  ["Studio Halo", "Natural"],
  ["The Fade Room", "Cuts"],
  ["Root Study", "Locs"],
  ["Press Club", "Silk press"],
  ["Coil Practice", "Natural"],
  ["Braid Archive", "Braids"],
  ["Crop Circle", "Cuts"],
  ["Loc Journal", "Locs"],
  ["Gloss Studio", "Silk press"],
  ["Twist Friends", "Twists"],
  ["Pattern School", "Cornrows"],
  ["Cape Cut Collective", "Cuts"],
  ["Colour Circle", "Locs"],
  ["The Bob Edit", "Silk press"],
  ["Texture Notes", "Natural"],
  ["Crown Pattern", "Braids"],
  ["Clipper Club", "Cuts"],
  ["Taper Study", "Cuts"],
  ["Curl Exchange", "Natural"],
  ["Raised Lines", "Cornrows"],
  ["Wave Rhythm", "Waves"],
  ["Twist Atlas", "Twists"],
  ["Sunday Updos", "Updos"],
  ["Lace Notes", "Wigs"],
  ["Low Bun Club", "Updos"],
  ["Loc Silhouettes", "Locs"],
  ["Coil Colour", "Natural"],
  ["Fringe Society", "Wigs"],
  ["Pattern Map", "Cornrows"],
  ["Wave Studies", "Waves"],
  ["Studio Weft", "Wigs"],
  ["Soft Geometry", "Cuts"],
  ["Twist Circle", "Twists"],
  ["Occasion Archive", "Updos"],
  ["Contour Club", "Cornrows"],
  ["Form and Finish", "Silk press"],
  ["Braid Frames", "Braids"],
  ["Half Up Studio", "Updos"],
  ["Wave Library", "Waves"],
  ["Knotless Notes", "Braids"],
  ["Fine Lines", "Cornrows"],
  ["Comb Twist Club", "Twists"],
  ["Round Crown", "Natural"],
  ["Curved Parts", "Cornrows"],
  ["Velvet Waves", "Waves"],
  ["The Lace Edit", "Wigs"],
  ["Short Coil Studio", "Natural"],
  ["Rope Twist Room", "Twists"],
  ["Wrapped Locs", "Locs"],
  ["Razor Lines", "Cuts"],
  ["Bob Gallery", "Silk press"],
  ["The Fringe Archive", "Wigs"],
  ["Bridal Forms", "Updos"],
  ["Loc Lengths", "Locs"],
  ["Stitch School", "Cornrows"],
  ["Finger Wave Club", "Waves"],
  ["Pinned Shapes", "Updos"],
  ["Braided Crowns", "Braids"],
  ["Texture and Twist", "Twists"],
] as const;
export type Focus = (typeof labels)[number][1];
export const focuses: Focus[] = [...new Set(labels.map((row) => row[1]))];
const localities = [
  "Osu",
  "Labone",
  "Adabraka",
  "East Legon",
  "Cantonments",
  "Aburi",
  "Spintex",
  "Jamestown",
];
export const editorialAccounts = labels.map(([name, focus], i) => ({
  id: "editorial-" + name.toLowerCase().replaceAll(" ", "-"),
  name,
  kind: "Organization" as const,
  plan: grants[i],
  focus,
  area: localities[i % localities.length],
  country: "GH",
  collection: name + " lookbook",
}));
export type EditorialAccount = (typeof editorialAccounts)[number];
export const seedAccount = (id: string) =>
  editorialAccounts.find((account) => account.id === id);

const styles: Record<Focus, string[]> = {
  Braids: ["Knotless box braids", "Ghana braids", "Halo braid", "Braided bob"],
  Cornrows: [
    "Curved cornrows",
    "Straight-back rows",
    "Stitch cornrows",
    "Side-swept cornrows",
  ],
  Cuts: ["Low taper", "High-top fade", "Textured crop", "Temple fade"],
  Locs: ["Starter locs", "Barrel twists on locs", "Loc bob", "Wrapped loc bun"],
  Natural: ["Afro puff", "Rounded coils", "Twist-out", "Tapered afro"],
  "Silk press": [
    "Blunt bob",
    "Side-parted lengths",
    "Layered press",
    "Curved undercut bob",
  ],
  Twists: ["Flat twists", "Two-strand twists", "Mini twists", "Rope twists"],
  Updos: [
    "Braided chignon",
    "Sculpted high bun",
    "Low twisted bun",
    "Pinned updo",
  ],
  Wigs: ["Lace-front bob", "Coily wig", "Fringed wig", "Side-part wig"],
  Waves: ["Finger waves", "Brush waves", "Loose waves", "Sculpted waves"],
};
// Distinct visual assignments within each style family keep the same brief from being issued to several accounts.
const lensSets = [
  ["shape in profile", "front and hairline", "parting and texture"],
  ["silhouette from behind", "three-quarter outline", "texture in side light"],
  ["crown close-up", "detail near the ear", "front silhouette"],
  ["evenly lit top view", "finish at the nape", "profile in soft shadow"],
  [
    "side-to-back transition",
    "outer edge in detail",
    "texture against a plain background",
  ],
  [
    "shape from above",
    "outline beside a bright wall",
    "front in diffuse light",
  ],
  ["crown from the left", "nape in three-quarter view", "front edge close-up"],
  [
    "profile under window light",
    "back edge detail",
    "texture and negative space",
  ],
  [
    "detail from above",
    "outline on a dark background",
    "side detail in daylight",
  ],
  [
    "front in oblique light",
    "texture from behind",
    "crown against a pale backdrop",
  ],
];
export function briefsFor(account: EditorialAccount) {
  const family = editorialAccounts.filter((a) => a.focus === account.focus);
  const lenses =
    lensSets[family.findIndex((a) => a.id === account.id) % lensSets.length];
  return styles[account.focus].flatMap((style, index) =>
    lenses.map((lens, angle) => ({
      id:
        account.id +
        "/" +
        String(index * lenses.length + angle + 1).padStart(2, "0"),
      accountId: account.id,
      title: style + " · " + lens,
      collection: account.collection,
      area: account.area,
      country: account.country,
      plan: account.plan,
      focus: account.focus,
    })),
  );
}
export type Brief = ReturnType<typeof briefsFor>[number];
export const allBriefs = editorialAccounts.flatMap(briefsFor);
export const findBrief = (id: string) =>
  allBriefs.find((brief) => brief.id === id);
