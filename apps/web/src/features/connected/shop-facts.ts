// What a shopper must know about a product before buying (M-161): the PIM's specifications, the
// facts of the chosen version, condition and faults, and what one price buys. No React here, so
// tests import it directly.

/** One detail. `code` is the PIM's own name for it; a fact without one comes from WooCommerce or a choice. */
export type Fact = { name: string; options: string[]; code?: string; group?: string };
/** A version's own facts win over the product's; one without options does not apply to that version. */
type VersionFacts = { price?: number; facts?: Fact[] };
type Version = VersionFacts & { price: number; was?: number; unit?: string };
/** The part of a product that facts are read from. */
export type WithFacts = { variable?: boolean; attributes?: Fact[]; variations?: VersionFacts[] };
type Described = { price: number; was?: number; unit?: string; variable?: boolean; attributes?: Fact[]; variations?: Version[] };

export const DEPENDS = "Depends on the version you choose";
const CONDITION = ["condition", "condition_grade", "known_faults"];

/** The coded facts that hold for the chosen version. Before one is chosen, a fact says so only when versions really differ. */
export function factsFor(product: WithFacts, chosen: VersionFacts | null): Fact[] {
  const shared = (product.attributes ?? []).filter(fact => fact.code);
  const versions = product.variable ? chosen ? [chosen] : product.variations ?? [] : [];
  const own = new Map<string, Fact>();
  for (const fact of versions.flatMap(version => version.facts ?? [])) {
    if (!fact.code || own.has(fact.code)) continue;
    const base = shared.find(other => other.code === fact.code);
    const values = new Set(versions.map(version => (version.facts?.find(other => other.code === fact.code) ?? base)?.options.join("\n") ?? ""));
    own.set(fact.code, values.size === 1 ? fact : { ...fact, options: [DEPENDS] });
  }
  return [...shared.map(fact => own.get(fact.code!) ?? fact), ...[...own.values()].filter(fact => !shared.some(other => other.code === fact.code))].filter(fact => fact.options.length);
}

/** The facts under their headings, in the order they arrive, without the condition when it is already said beside the price. */
export function factGroups(facts: Fact[], conditionSaid = false): { name: string; facts: Fact[] }[] {
  const groups = new Map<string, Fact[]>();
  for (const fact of facts) if (!conditionSaid || !CONDITION.includes(fact.code ?? "")) groups.set(fact.group ?? "", [...(groups.get(fact.group ?? "") ?? []), fact]);
  return [...groups].map(([name, own]) => ({ name: name || (groups.size > 1 ? "Other" : ""), facts: own }));
}

const isNew = (words: string) => /^(brand )?new$/i.test(words);
const noFaults = (words: string) => /^(none( found| known)?|no( known)? faults?( found)?)\.?$/i.test(words);
/** What is said beside the price when goods are not new or have a fault; null for new goods without one. */
export function conditionOf(facts: Fact[]): { label: string; grade: string; faults: string } | null {
  const [label, grade, faults] = CONDITION.map(code => facts.find(fact => fact.code === code)?.options.join(", ") ?? "");
  const used = Boolean(label) && !isNew(label);
  const faulty = Boolean(faults) && !noFaults(faults);
  if (label === DEPENDS || !label && (grade === DEPENDS || faults === DEPENDS)) return { label: "The condition depends on the version you choose", grade: "", faults: "" };
  return used || faulty ? { label: label || "Known faults", grade, faults } : null;
}
/** For a card: "Used" or "Known faults"; "Not all new" or "Some have known faults" when only some versions do. */
export function conditionBadge(product: WithFacts): string {
  const shared = (product.attributes ?? []).find(fact => fact.code === "condition")?.options[0] ?? "";
  if (shared && !isNew(shared)) return shared;
  const said = (fact: Fact) => Boolean(fact.options[0]) && (fact.code === "condition" ? !isNew(fact.options[0]) : fact.code === "known_faults" && !noFaults(fact.options[0]));
  if (product.attributes?.some(said)) return "Known faults";
  const some = (product.variations ?? []).flatMap(version => version.facts ?? []).filter(said);
  return some.some(fact => fact.code === "condition") ? "Not all new" : some.length ? "Some have known faults" : "";
}

/** " per yard" after a price; empty for goods sold by the piece, or while versions differ and none is chosen. */
export function perUnit(product: Described, chosen: Version | null = null): string {
  const units = product.variable && !chosen ? [...new Set((product.variations ?? []).map(version => version.unit ?? ""))] : [(chosen ?? product).unit ?? ""];
  return units.length === 1 && units[0] ? " per " + units[0] : "";
}
/** The price before a sale, only when it is higher than today's. */
export function wasPrice(product: Described, chosen: Version | null = null): number | null {
  const item = product.variable ? chosen : product;
  return item?.was && item.was > item.price ? item.was : null;
}
