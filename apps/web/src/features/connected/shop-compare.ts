// Comparing shop products (M-146): which rows the table shows. Kept apart so it can be tested.
type Comparable = { variable?: boolean; attributes?: { name: string; options: string[] }[]; variationAttributes?: { name: string; options: string[] }[] };

/** Each option and detail any of the products has, in first-seen order, with every product's own value ("" when it has none). */
export function compareRows(products: Comparable[]): { name: string; values: string[] }[] {
  const all = products.map(product => {
    const values = new Map<string, string>();
    for (const item of [...(product.variable ? product.variationAttributes ?? [] : []), ...(product.attributes ?? [])]) {
      const key = item.name.trim().toLowerCase();
      if (key && item.options.length && !values.has(key)) values.set(key, item.options.join(", "));
    }
    return values;
  });
  const names = new Map<string, string>();
  for (const product of products) for (const item of [...(product.variable ? product.variationAttributes ?? [] : []), ...(product.attributes ?? [])]) {
    const key = item.name.trim().toLowerCase();
    if (key && !names.has(key)) names.set(key, item.name.trim());
  }
  return [...names].map(([key, name]) => ({ name, values: all.map(values => values.get(key) ?? "") })).filter(row => row.values.some(Boolean));
}
