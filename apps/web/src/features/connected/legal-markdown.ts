/**
 * A small reader for the legal and help pages in docs/legal/matlao (M-069). It understands
 * only what those files use: ## and ### headings, paragraphs, - and 1. lists, tables, block
 * quotes, **bold**, `code` and links. Anything else is shown as plain text, never as HTML.
 */
export type Inline =
  | { kind: "text"; text: string }
  | { kind: "strong"; text: string; placeholder: boolean }
  | { kind: "code"; text: string }
  | { kind: "link"; text: string; href: string; external: boolean };

export type Block =
  | { kind: "heading"; level: 2 | 3; text: string; id: string }
  | { kind: "paragraph"; content: Inline[] }
  | { kind: "list"; ordered: boolean; items: Inline[][] }
  | { kind: "table"; head: Inline[][] | null; rows: Inline[][][] }
  | { kind: "quote"; paragraphs: Inline[][] };

export type LegalDocument = { title: string; version: string; date: string; effective: string; blocks: Block[] };

/** Links between the files become links between their app pages. */
const PAGES: Record<string, string> = {
  "terms-of-service.md": "/terms/",
  "privacy-notice.md": "/privacy/",
  "community-rules.md": "/rules/",
  "help.md": "/help/",
  "shop-terms.md": "/shop/terms/",
  "shop-returns.md": "/shop/returns/",
  "hair-returns.md": "/shop/returns/hair/",
  "shop-delivery.md": "/shop/delivery/",
  "buyer-protection.md": "/shop/protection/",
  "wallet-rules.md": "/wallet/rules/",
  "fraud-rules.md": "/trust/fraud/",
};

export const PLACEHOLDER = "[OWNER TO CONFIRM";

/** "5. Appeals" becomes "appeals", so /rules/#appeals stays stable when sections are renumbered. */
export function headingId(text: string) {
  return text.toLowerCase().replace(/^\d+\.\s*/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Returns a safe address for a link, or null to show the text alone. */
export function linkTarget(href: string): { href: string; external: boolean } | null {
  const [file, anchor] = href.split("#", 2);
  if (file in PAGES) return { href: PAGES[file] + (anchor ? "#" + anchor : ""), external: false };
  if (!file && anchor) return { href: "#" + anchor, external: false };
  if (/^\/(?!\/)/.test(href)) return { href, external: false };
  if (/^https:\/\/[^\s/]+/.test(href) || /^mailto:[^\s]+$/.test(href)) return { href, external: true };
  return null;
}

export function parseInline(source: string): Inline[] {
  const out: Inline[] = [];
  const pattern = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  const text = (value: string) => {
    if (!value) return;
    const previous = out[out.length - 1];
    if (previous?.kind === "text") previous.text += value;
    else out.push({ kind: "text", text: value });
  };
  for (const match of source.matchAll(pattern)) {
    text(source.slice(last, match.index));
    last = match.index + match[0].length;
    if (match[1] !== undefined) out.push({ kind: "strong", text: match[1], placeholder: match[1].startsWith(PLACEHOLDER) });
    else if (match[2] !== undefined) out.push({ kind: "code", text: match[2] });
    else {
      const target = linkTarget(match[4]);
      if (target) out.push({ kind: "link", text: match[3], ...target });
      else text(match[3]);
    }
  }
  text(source.slice(last));
  return out;
}

const cells = (row: string) => row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(cell => cell.trim());
const isDivider = (row: string) => /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/.test(row.trim());
const plain = (inline: Inline[]) => inline.map(part => part.text).join("");

export function parseLegal(markdown: string): LegalDocument {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let title = "";
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) { i++; continue; }
    if (trimmed.startsWith("```")) {
      // Code fences are not part of the drafts; skip them rather than show tooling notes.
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) i++;
      i++;
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (heading) {
      const text = heading[2].trim();
      if (heading[1].length === 1) { if (!title) title = text; }
      else blocks.push({ kind: "heading", level: heading[1].length as 2 | 3, text, id: headingId(text) });
      i++;
      continue;
    }
    if (trimmed.startsWith(">")) {
      const paragraphs: Inline[][] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        const body = lines[i].trim().replace(/^>\s?/, "");
        if (body) paragraphs.push(parseInline(body));
        i++;
      }
      blocks.push({ kind: "quote", paragraphs });
      continue;
    }
    if (trimmed.startsWith("|")) {
      const rows: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(lines[i++]);
      const hasHead = rows.length > 1 && isDivider(rows[1]);
      const headCells = hasHead ? cells(rows[0]) : null;
      const body = (hasHead ? rows.slice(2) : rows).filter(row => !isDivider(row));
      blocks.push({
        kind: "table",
        head: headCells && headCells.some(Boolean) ? headCells.map(parseInline) : null,
        rows: body.map(row => cells(row).map(parseInline)),
      });
      continue;
    }
    const bullet = /^([-*]|\d+\.)\s+/;
    if (bullet.test(trimmed)) {
      const ordered = /^\d+\./.test(trimmed);
      const items: Inline[][] = [];
      while (i < lines.length && bullet.test(lines[i].trim()) && /^\d+\./.test(lines[i].trim()) === ordered) {
        items.push(parseInline(lines[i].trim().replace(bullet, "")));
        i++;
      }
      blocks.push({ kind: "list", ordered, items });
      continue;
    }
    const paragraph: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|>|\||[-*]\s|\d+\.\s|```)/.test(lines[i].trim())) paragraph.push(lines[i++].trim());
    blocks.push({ kind: "paragraph", content: parseInline(paragraph.join(" ")) });
  }
  // The version and dates live in the first table, as rows such as "| Version | Draft 0.1 |".
  const facts = new Map<string, string>();
  const table = blocks.find(block => block.kind === "table");
  if (table?.kind === "table") for (const row of table.rows) if (row.length >= 2) facts.set(plain(row[0]).toLowerCase(), plain(row[1]));
  return { title, version: facts.get("version") ?? "", date: facts.get("date of this draft") ?? "", effective: facts.get("in force from") ?? "", blocks };
}

/** A page applies once its "In force from" row holds a real date. Until then it is a draft. */
export function inForce(doc: LegalDocument) {
  return /^\d{1,2} [A-Z][a-z]+ \d{4}$/.test(doc.effective);
}

/**
 * What a reader needs first (M-152): a policy in force opens with its opening lines, then its
 * "In short" list, before the contents and the full text. Its version and date become one line,
 * so a table that holds nothing else is left out. A draft keeps its order.
 */
export function legalLayout(all: Block[], applies: boolean): { lead: Block[]; short: Block[]; blocks: Block[] } {
  if (!applies) return { lead: [], short: [], blocks: all };
  const first = all.findIndex(block => block.kind === "heading");
  const opening = first < 0 ? all : all.slice(0, first);
  const onlyDates = (block: Block) => block.kind === "table" && !block.head && block.rows.every(row => ["version", "in force from"].includes(plain(row[0]).toLowerCase()));
  const lead = opening.filter(block => !onlyDates(block));
  const rest = first < 0 ? [] : all.slice(first);
  const heading = rest[0];
  if (heading?.kind !== "heading" || heading.id !== "in-short") return { lead, short: [], blocks: rest };
  const next = rest.findIndex((block, index) => index > 0 && block.kind === "heading");
  return { lead, short: rest.slice(1, next < 0 ? undefined : next), blocks: next < 0 ? [] : rest.slice(next) };
}

/** The page shows its own draft notice, so the file's opening "Draft" box is left out there. */
export function pageBlocks(doc: LegalDocument): Block[] {
  const first = doc.blocks[0];
  return first?.kind === "quote" && /^draft/i.test(plain(first.paragraphs[0] ?? [])) ? doc.blocks.slice(1) : doc.blocks;
}
