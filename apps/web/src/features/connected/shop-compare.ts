// Comparing shop products (M-146): which rows the table shows. Kept apart so it can be tested.
import { factsFor, type Fact, type WithFacts } from "./shop-facts.ts";

/** The bar's link to the comparison, read out. */
export const compareLabel = (count: number) => count ? `Compare, ${count} ${count === 1 ? "product" : "products"}` : "Compare";

type Comparable = WithFacts & { variationAttributes?: { name: string; options: string[] }[] };
/** Options first, then details; a detail that differs between versions says so (M-161). */
const detailsOf = (product: Comparable) => [...(product.variable ? product.variationAttributes ?? [] : []), ...(product.attributes ?? []).filter(fact => !fact.code), ...namedOnce(factsFor(product, null))];
/** Two facts may share a name ("Weight" of the goods and of the parcel): a table row then holds both. */
function namedOnce(facts: Fact[]): Fact[] {
  const rows = new Map<string, Fact>();
  for (const fact of facts) {
    const key = fact.name.trim().toLowerCase(); const first = rows.get(key); const value = fact.options.join(", ");
    rows.set(key, first ? { ...first, options: [[...new Set([...first.options[0].split("; "), value])].join("; ")] } : { ...fact, options: [value] });
  }
  return [...rows.values()];
}

/** Each option and detail any of the products has, in first-seen order, with every product's own value ("" when it has none). */
export function compareRows(products: Comparable[]): { name: string; values: string[] }[] {
  const all = products.map(product => {
    const values = new Map<string, string>();
    for (const item of detailsOf(product)) {
      const key = item.name.trim().toLowerCase();
      if (key && item.options.length && !values.has(key)) values.set(key, item.options.join(", "));
    }
    return values;
  });
  const names = new Map<string, string>();
  for (const product of products) for (const item of detailsOf(product)) {
    const key = item.name.trim().toLowerCase();
    if (key && !names.has(key)) names.set(key, item.name.trim());
  }
  return [...names].map(([key, name]) => ({ name, values: all.map(values => values.get(key) ?? "") })).filter(row => row.values.some(Boolean));
}
