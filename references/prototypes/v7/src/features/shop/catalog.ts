import { getActorId } from "../account/actor.ts";
import { getStaffRole } from "../membership/staff-role.ts";
export type OfficialProduct = {
  id: string;
  title: string;
  description: string;
  category: "Styling tools" | "Accessories";
  price: number;
  stock: number;
  image: string;
  pickup: boolean;
};
export const officialProducts: OfficialProduct[] = [
  {
    id: "comb",
    title: "Amber detangling comb",
    description: "Wide rounded teeth and a compact handle.",
    category: "Styling tools",
    price: 38,
    stock: 8,
    image: "comb",
    pickup: true,
  },
  {
    id: "scrunchie",
    title: "Plum satin scrunchie",
    description: "One gathered satin tie in deep plum.",
    category: "Accessories",
    price: 22,
    stock: 12,
    image: "scrunchie",
    pickup: true,
  },
  {
    id: "clips",
    title: "Studio sectioning clips",
    description: "A set of three long clips in terracotta.",
    category: "Styling tools",
    price: 36,
    stock: 10,
    image: "clips",
    pickup: true,
  },
  {
    id: "pick",
    title: "Wood-handled hair pick",
    description: "Metal tines and a smooth wooden grip.",
    category: "Styling tools",
    price: 45,
    stock: 5,
    image: "pick",
    pickup: true,
  },
  {
    id: "wrap",
    title: "Cinnamon satin wrap",
    description: "A soft square wrap with a stitched edge.",
    category: "Accessories",
    price: 58,
    stock: 7,
    image: "wrap",
    pickup: true,
  },
  {
    id: "brush",
    title: "Detailing edge brush",
    description: "Fine bristles and a tapered sectioning tip.",
    category: "Styling tools",
    price: 24,
    stock: 6,
    image: "brush",
    pickup: true,
  },
];
// Public deep links to original product pages. No merchant images, price or currency projection.
export const externalProducts = [
  {
    id: "curl-20",
    category: "Wigs",
    title: "20-inch kinky curl lace-front wig",
    url: "https://flairoc.com/intl/buy/20-inch-kinky-curl-lace-front-synthetic-wig-burgundy-red-wig-best-natural-looking-curly-wig-for-daily-wear-usa/",
  },
  {
    id: "straight-32",
    category: "Wigs",
    title: "32-inch straight blonde synthetic wig",
    url: "https://flairoc.com/intl/buy/32-inch-straight-blonde-synthetic-wig-long-heat-resistant-synthetic-hair-for-women/",
  },
];
export const countryNames: Record<string, string> = {
  GH: "Ghana",
  NG: "Nigeria",
  US: "United States",
};
export const marketEvent = "matlao:shopping-country";
export const marketDefaults = {
  officialEnabled: true,
  officialCountries: ["GH"],
  officialCategories: ["Styling tools", "Accessories"],
  deliveryCountries: ["GH"],
  externalEnabled: true,
  externalCountries: ["GH"],
  externalCategories: ["Wigs"],
  domains: ["Hair"],
};
export type MarketRules = typeof marketDefaults;
const settingsKey = "matlao:market-settings:v1";
type SettingsLog = {
  at: number;
  by: string;
  reason: string;
  before: MarketRules;
  after: MarketRules;
};
function settingsRecord(): { rules: MarketRules; audit: SettingsLog[] } {
  try {
    const raw = localStorage.getItem(settingsKey);
    if (raw) {
      const row = JSON.parse(raw);
      return {
        rules: { ...marketDefaults, ...row.rules },
        audit: row.audit ?? [],
      };
    }
  } catch {}
  return { rules: marketDefaults, audit: [] };
}
export const marketConfig = () => settingsRecord().rules;
export const marketAudit = () =>
  getStaffRole() === "Shop operator" ? settingsRecord().audit : [];
export function saveMarketRules(rules: MarketRules, reason: string) {
  if (getStaffRole() !== "Shop operator" || getActorId() === "guest")
    throw new Error("Choose the Shop operator role first.");
  if (!reason.trim()) throw new Error("Enter a reason for the market change.");
  const stored = settingsRecord();
  const audit = [
    ...stored.audit,
    {
      at: Date.now(),
      by: getActorId(),
      reason: reason.trim(),
      before: stored.rules,
      after: rules,
    },
  ];
  localStorage.setItem(settingsKey, JSON.stringify({ rules, audit }));
  window.dispatchEvent(new Event(marketEvent));
}
export function readMarket() {
  try {
    const v = localStorage.getItem("matlao:shopping-country");
    return v && countryNames[v] ? v : "GH";
  } catch {
    return "GH";
  }
}
export function writeMarket(country: string) {
  if (!countryNames[country]) return;
  localStorage.setItem("matlao:shopping-country", country);
  window.dispatchEvent(new Event(marketEvent));
}
export const officialIn = (market: string, domain = "Hair") =>
  marketConfig().officialEnabled &&
  marketConfig().officialCountries.includes(market) &&
  marketConfig().domains.includes(domain);
export const externalIn = (market: string, domain = "Hair") =>
  marketConfig().externalEnabled &&
  marketConfig().externalCountries.includes(market) &&
  marketConfig().domains.includes(domain);
export const productById = (id: string) =>
  officialProducts.find((p) => p.id === id);
export const money = (total: number) => "GHS " + total.toLocaleString("en-GH");

export function permittedProducts(market: string, domain = "Hair") {
  return officialIn(market, domain)
    ? officialProducts.filter(
        (p) =>
          p.stock > 0 && marketConfig().officialCategories.includes(p.category),
      )
    : [];
}
