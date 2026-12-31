// Words and small rules for the shop's pages (M-144), apart from React so tests import them.
type PromiseProduct = { store?: { mode: "sell" | "redirect" }; pickup?: boolean; pickupOnly?: true };
type PromiseSettings = { deliveryCountries: string[]; pickupEnabled: boolean; pickupDesk: string; countries: Record<string, string>; deliveryAreas?: string[] };

/** A connected store prices delivery before payment (M-117); the original shop quotes it afterwards. */
export const pricedBeforePayment = (product: PromiseProduct) => product.store?.mode === "sell";

/**
 * How delivery and payment work for the products on show, one plain sentence each. Only what is
 * true today: nothing about dates, returns or packing time, which the shop has not promised.
 */
export function deliverySentence(products: PromiseProduct[], settings: PromiseSettings): string {
  const here = products.filter(product => product.store?.mode !== "redirect" && !product.pickupOnly);
  if (!here.length || !settings.deliveryCountries.length) return "";
  if (settings.deliveryAreas && !settings.deliveryAreas.length && here.every(pricedBeforePayment)) return "";
  const where = settings.deliveryCountries.map(code => settings.countries[code] ?? code).join(", ");
  // M-151: a connected store may offer a courier, a bus station or both, by basket, so the bag says which.
  if (here.every(pricedBeforePayment)) return `Delivery in ${where}. Your bag shows the choices and their prices before you pay.`;
  if (here.some(pricedBeforePayment)) return `Delivery in ${where}. Your bag shows how delivery is priced.`;
  return `Delivery to ${where}. You pay for the goods, then approve a delivery price.`;
}

/** Tags members use for looks, by the word in a product's title or category that points to them. */
const LOOK_TAGS: [RegExp, string][] = [
  [/\b(braid(s|ing)?|knotless|cornrows?)\b/i, "braids"], [/\b(wigs?|lace[- ]front|frontals?)\b/i, "wigs"], [/\b(locs?|dreadlocks?)\b/i, "locs"],
  [/\btwists?\b/i, "twists"], [/\b(curls?|curly|coily)\b/i, "curls"], [/\b(ponytails?)\b/i, "ponytail"], [/\b(silk press|straighten(er|ing)?)\b/i, "silkpress"],
];
/** The hashtag whose posts could give ideas for this product; null when nothing clearly fits. */
export function lookTag(product: { title: string; category: string; categories?: string[] }): string | null {
  for (const text of [[product.category, ...(product.categories ?? [])].join(" "), product.title]) {
    const found = LOOK_TAGS.find(([pattern]) => pattern.test(text));
    if (found) return found[1];
  }
  return null;
}

/** Inches in an option such as "18 in", "18 inches" or 18"; null for anything else. */
export function lengthInches(option: string): number | null {
  const found = /^\s*(\d{1,2}(?:\.\d)?)\s*(?:in|inch|inches|["”″])\s*$/i.exec(option);
  const value = found ? Number(found[1]) : NaN;
  return value >= 4 && value <= 40 ? value : null;
}
/** Where straight hair of this length usually ends, measured from the crown. */
export function lengthPlace(value: number): string {
  if (value < 9) return "around the ears and jaw";
  if (value < 13) return "between the chin and the shoulders";
  if (value < 16) return "at the shoulders";
  if (value < 19) return "on the upper back";
  if (value < 23) return "at the middle of the back";
  if (value < 28) return "near the waist";
  return "below the waist";
}

/** "4 lengths · 2 colours": what a card says is there to choose. */
export function choicesLine(attributes: { name: string; options: string[] }[] | undefined): string {
  const plural: Record<string, string> = { length: "lengths", colour: "colours", color: "colours", size: "sizes", texture: "textures", style: "styles", density: "densities" };
  const parts = (attributes ?? []).filter(a => a.options.length > 1).slice(0, 2).map(a => `${a.options.length} ${plural[a.name.trim().toLowerCase()] ?? a.name.trim().toLowerCase() + " options"}`);
  return parts.join(" · ");
}
/** A real, small stock count, said plainly; unmanaged stock (99) and healthy counts say nothing. */
export const lowStock = (stock: number) => stock > 0 && stock <= 3 ? `Only ${stock} left` : "";
const NEW_DAYS = 21;
export function isNew(createdAt: string | null | undefined, now: number): boolean {
  const at = createdAt ? Date.parse(createdAt) : NaN;
  return Number.isFinite(at) && now - at >= 0 && now - at < NEW_DAYS * 86_400_000;
}

/** What to say once waiting orders were asked about: an order that closed is never called paid. */
export function checkedMessage(stages: string[]): string {
  const moved = stages.filter(stage => stage !== "awaiting-payment");
  if (!moved.length) return "";
  return moved.every(stage => stage === "cancelled") ? "An order closed without a confirmed payment. See why below." : moved.some(stage => stage === "needs-review") ? "The shop is checking a payment. See the order below." : "Payment confirmed. Your order is placed.";
}

/** What to say after "Cancel order": the order may have been paid in the meantime (M-224). */
export function cancelledMessage(order: { stage: string; goodsPaidAt?: string | null }): string {
  if (order.stage === "cancelled") return "Order cancelled. Its items are back in your bag.";
  if (order.stage === "needs-review") return "A payment arrived for this order, so it was not cancelled. The shop is checking it.";
  return order.goodsPaidAt ? "This order is already paid, so it was not cancelled." : "This order was not cancelled. See where it stands below.";
}

type Tracked = { stage: string; method: "pickup" | "delivery"; backend?: "woocommerce" | "medusa"; readyAt?: string | null; deliveredAt?: string | null };
export type OrderStep = { label: string; state: "done" | "now" | "next" };
/** Where a live order is, as four or five steps; null once it is cancelled, refunded or under review. */
export function orderSteps(order: Tracked): OrderStep[] | null {
  const pickup = order.method === "pickup";
  // Only a connected store reports that a delivery arrived, so the others end at "On its way".
  const labels = pickup ? ["Paid", "Being prepared", "Ready to collect", "Collected"]
    : order.backend === "medusa" ? ["Paid", "Being prepared", "On its way", "Delivered"]
    : ["Goods paid", "Delivery paid", "Being prepared", "On its way"];
  const quoted = !pickup && order.backend !== "medusa";
  // How many steps are behind the order. The step after them is the one happening now.
  const done = order.stage === "awaiting-payment" ? 0
    : ["awaiting-quote", "quote-ready", "delivery-due", "quote-expired"].includes(order.stage) ? 1
    : order.stage === "ready-to-dispatch" ? (quoted ? 2 : 1)
    : order.stage === "pickup" ? (order.readyAt ? 2 : 1)
    : order.stage === "dispatched" ? (order.deliveredAt ? labels.length : labels.indexOf("On its way"))
    : order.stage === "collected" ? labels.length : -1;
  return done < 0 ? null : labels.map((label, at) => ({ label: at === done && label.endsWith("aid") ? (at ? "Delivery payment" : "Payment") : label, state: at < done ? "done" : at === done ? "now" : "next" }));
}

/** The day a paid delivery was promised for, in the shop's own time; words is "today, …", "tomorrow, …" or "on …". */
export type DueDay = { date: string; words: string; passed: boolean };
/** Said to the member. A day that passed is not repeated as if it were still to come. */
export const dueText = (due: DueDay) => due.passed ? `It was due ${due.words}.` : `It should arrive ${due.words}.`;

/** The goods have reached the shopper, as far as the shop can tell; the server checks the same before taking a review (M-146). */
export function canReview(order: { stage: string; backend?: string; deliveredAt?: string | null }): boolean {
  return order.stage === "collected" || Boolean(order.deliveredAt) || (order.stage === "dispatched" && order.backend !== "medusa");
}

/** M-157: "Sold by …" for a bag or an order. Empty while the shop does not name sellers. */
export function soldByLine(names: (string | null | undefined)[]): string {
  const known = [...new Set(names.filter((name): name is string => Boolean(name)))];
  return known.length ? "Sold by " + known.join(" and ") : "";
}
