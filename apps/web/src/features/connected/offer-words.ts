import type { AttachedOffering, Offering, OfferingOwner, OfferingSummary } from "./contracts";

// M-220: how a product or service speaks inside a post. Pure functions, so the wording can be tested.

const KEEP = new Set(["VIP", "AC", "DIY", "UK", "USA", "CEO", "IT", "PA", "AI"]);

/**
 * Words typed all in capitals, in sentence case. They read as shouting and take a third more room.
 * Only what is shown changes; what the seller wrote stays as it is, also in their form.
 * `names` are words that keep a capital: the seller and the places.
 */
export function calm(text: string, names: string[] = []): string {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (letters < 4 || /\p{Ll}/u.test(text)) return text;
  const proper = new Map(names.flatMap(name => name.split(/\s+/u)).filter(word => /\p{Ll}/u.test(word)).map(word => [word.toLowerCase(), word]));
  return text.replace(/[\p{L}’']+/gu, (word, at: number) => {
    const lower = word.toLowerCase();
    const known = proper.get(lower);
    if (known) return known;
    if (lower === "i" || /^i[’']/.test(lower)) return "I" + lower.slice(1);
    // Short words without a vowel are abbreviations: HD, DJ, MC, TV.
    if (KEEP.has(word) || (word.length > 1 && word.length <= 3 && !/[aeiouy]/.test(lower))) return word;
    const starts = /(^|[.!?]\s+|\n\s*)$/u.test(text.slice(0, at));
    return starts ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
  });
}

const NOT_A_FIRST_NAME = /^(the|a|an|mr|mrs|ms|miss|dr|prof|rev|madam|madame|sir|auntie|aunty|uncle|sister|sis|brother|bro|maame|mama|king|queen|nana|togbe|chief)\.?$/i;

/** Words of a business name: "Crown Studio" and "Beauty by Esi" stay whole, also on a personal account. */
const BUSINESS = /\b(studios?|salon|beauty|hair|braids|barbers?|barbering|academy|school|shop|store|spa|nails|fashion|photography|photos|foods?|kitchen|catering|repairs?|services?|ventures|enterprise|company|ltd|events?|by|and)\b|&/i;

/** What to call them in a sentence: the first name of a person, the whole name of a business. */
export function callName(owner: OfferingOwner): string {
  const name = owner.displayName.trim();
  const first = name.split(/\s+/u)[0] ?? "";
  return owner.organization || BUSINESS.test(name) || first.length < 3 || NOT_A_FIRST_NAME.test(first) ? name : first;
}

type Spoken = Pick<OfferingSummary, "kind" | "name" | "owner" | "price">;
type Shared = Pick<AttachedOffering, "kind" | "owner" | "recommended" | "paid">;

/**
 * Whose it is, in the same form for everybody: the provider first, then who put it in the post when
 * that was somebody else. The author of a post is not always the provider.
 */
export function attribution(offering: Shared, author: string): string[] {
  const by = "By " + offering.owner.displayName;
  if (!offering.recommended) return [by];
  return [by, (offering.paid ? "Paid partnership with " : "Recommended by ") + callName({ id: "", displayName: author })];
}

/** A service its provider added themselves: never "by", which could be read as who made the pictured look. */
export function addedBy(offering: Pick<Offering, "owner" | "place">): string[] {
  return ["Service from " + offering.owner.displayName, ...(offering.place?.name ? [offering.place.name] : [])];
}

/** The line in the feed for services other providers added to a post. */
export function similarServices({ count, name }: { count: number; name: string }): string {
  return "Similar services from " + name + (count > 2 ? " and " + (count - 1) + " others" : count === 2 ? " and 1 other" : "");
}

/** Two letters for somebody without a photo here. */
export function initialsOf(name: string): string {
  return name.split(/\s+/u).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase();
}

/** A first message people can send as it is, or change (as M-173 does for a look). */
export function firstWords(offering: Spoken): string {
  const next = offering.kind === "product" ? "Is it available?" : offering.price ? "When are you free?" : "How much is it, and when are you free?";
  return `Hi ${callName(offering.owner)}, I’m interested in ${calm(offering.name)}. ${next}`;
}

/** Where it is offered, each place once. */
export function offerPlaces(offering: Pick<Offering, "place" | "serviceAreas">): string[] {
  return [offering.place, ...offering.serviceAreas].filter(Boolean).map(place => place.name).filter((name, index, all) => name && all.indexOf(name) === index);
}

/** The short form of a whole offering, for lists that have it already. */
export function summaryOf(offering: Offering, bookable: boolean): OfferingSummary {
  const { id, accountId, kind, name, owner, price, durationMinutes, homeVisits, reviews } = offering;
  return { id, accountId, kind, name, owner, price, durationMinutes, homeVisits, reviews, bookable, photo: offering.media.find(item => item.kind === "image" && item.url) };
}

/** What a profile offers, named by what is really there: "Services and prices". Without a single price it promises none. */
export function offersLabel(offerings: Pick<Offering, "kind" | "price">[]): string {
  const names = [offerings.some(item => item.kind === "product") && "products", offerings.some(item => item.kind === "service") && "services", offerings.some(item => item.price) && "prices"].filter(Boolean);
  const words = (names.length > 1 ? names.slice(0, -1).join(", ") + " and " : "") + names[names.length - 1];
  return words.charAt(0).toUpperCase() + words.slice(1);
}
