// Comparing shop products (M-146): which rows the table shows. Kept apart so it can be tested.
import { factsFor, type WithFacts } from "./shop-facts.ts";

type Comparable = WithFacts & { variationAttributes?: { name: string; options: string[] }[] };
/** Options first, then details; a detail that differs between versions says so (M-161). */
const detailsOf = (product: Comparable) => [...(product.variable ? product.variationAttributes ?? [] : []), ...(product.attributes ?? []).filter(fact => !fact.code), ...factsFor(product, null)];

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
