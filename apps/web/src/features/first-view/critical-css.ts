/**
 * The part of the style sheets that one page needs for its first drawing (M-229). A rule stays when an element
 * with its classes can stand in the page as it was sent; everything the page may need later comes with the whole
 * sheets a moment after. When in doubt a rule stays: one too many costs a few bytes, one too few shows a broken page.
 */
type Rule = { text: string; /** Null: always kept. Otherwise each way to match it, as the classes that it needs. */ needs: string[][] | null; inside?: { head: string; rules: Rule[] } };

/** Where the block or statement that starts at `from` ends, past strings and comments. */
function endOf(css: string, from: number): { open: number; end: number } {
  let depth = 0, open = -1;
  for (let i = from; i < css.length; i++) {
    const c = css[i];
    if (c === "\\") { i++; continue; }
    if (c === "/" && css[i + 1] === "*") { const close = css.indexOf("*/", i + 2); if (close < 0) break; i = close + 1; continue; }
    if (c === '"' || c === "'") { for (i++; i < css.length && css[i] !== c; i++) if (css[i] === "\\") i++; continue; }
    // An address without quotes may hold anything but a closing bracket.
    if (c === "(" && /url$/i.test(css.slice(Math.max(0, i - 3), i)) && !/^\s*["']/.test(css.slice(i + 1, i + 9))) { const close = css.indexOf(")", i); if (close < 0) break; i = close; continue; }
    if (c === "{") { if (depth++ === 0) open = i; }
    else if (c === "}") { if (--depth <= 0) return { open, end: i + 1 }; }
    else if (c === ";" && depth === 0) return { open: -1, end: i + 1 };
  }
  return { open, end: css.length };
}

/** Splits at commas that stand outside brackets. */
function selectors(list: string): string[] {
  const found: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i] === "(" || list[i] === "[") depth++;
    else if (list[i] === ")" || list[i] === "]") depth--;
    else if (list[i] === "," && depth === 0) { found.push(list.slice(from, i)); from = i + 1; }
  }
  return [...found, list.slice(from)];
}

/** The classes a selector cannot do without. What stands inside :not(), :is(), :where() or :has() is a choice, so it asks for nothing. */
function neededClasses(selector: string): string[] {
  let plain = "", depth = 0;
  for (const c of selector) {
    if (c === "(" || c === "[") depth++;
    if (depth === 0) plain += c;
    if (c === ")" || c === "]") depth--;
  }
  return [...plain.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map(match => match[1]);
}

export function parseRules(css: string): Rule[] {
  const rules: Rule[] = [];
  for (let at = 0; at < css.length;) {
    const { open, end } = endOf(css, at);
    const text = css.slice(at, end);
    const head = open < 0 ? "" : css.slice(at, open).replace(/\/\*[\s\S]*?\*\//g, "").trim();
    at = end;
    if (!text.trim()) continue;
    if (/^@(media|supports|container)\b/i.test(head)) rules.push({ text, needs: null, inside: { head, rules: parseRules(css.slice(open + 1, end - 1)) } });
    // Fonts, key frames, layers and names written with a backslash are kept as they are.
    else if (!head || head.startsWith("@") || head.includes("\\")) rules.push({ text, needs: null });
    else rules.push({ text, needs: selectors(head).map(neededClasses) });
  }
  return rules;
}

export function usedRules(rules: Rule[], classes: ReadonlySet<string>): string {
  let css = "";
  for (const rule of rules) {
    if (rule.inside) {
      const inner = usedRules(rule.inside.rules, classes);
      if (inner) css += rule.inside.head + "{" + inner + "}";
    } else if (!rule.needs || rule.needs.some(way => way.every(name => classes.has(name)))) css += rule.text;
  }
  return css;
}

export function classesIn(html: string): Set<string> {
  const names = new Set<string>();
  const seen = new Set<string>();
  for (const [, value] of html.matchAll(/\sclass="([^"]*)"/g)) {
    if (seen.has(value)) continue;
    seen.add(value);
    for (const name of value.split(/\s+/)) if (name) names.add(name);
  }
  return names;
}
