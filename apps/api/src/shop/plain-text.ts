import { decodeEntities } from './stores.js';

const ENTITIES: Record<string, string> = { nbsp: ' ', '#160': ' ', amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#8217': '’', '#8216': '‘', '#8220': '“', '#8221': '”', '#8211': '–', '#8212': '—', '#8230': '…' };
// Marks where a table's cell starts, where a table starts or ends, and where a line ends inside a cell, while it is read; no shop text contains them.
const CELL = '\u0001', HEAD = '\u0002', EDGE = '\u0003', PART = '\u0004';
const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹', LOWERED = '₀₁₂₃₄₅₆₇₈₉';
const small = (set: string, number: string) => [...number].map((n) => set[Number(n)]).join('');

// How much of a shop's text is read. Text pasted from an editor can carry ten times more markup than words.
const LONGEST = 100_000;

/** The start of a long text. A tag that the cut opened is dropped, or its insides would show. */
function startOf(value: string, max: number): string {
  if (value.length <= max) return value;
  const start = value.slice(0, max), open = start.lastIndexOf('<');
  return open > start.lastIndexOf('>') ? start.slice(0, open) : start;
}

/** Puts one table cell on one line, with a mark for each line inside it. */
const cellWords = (_: string, kind: string, inner: string) => (kind.toLowerCase() === 'h' ? HEAD : CELL)
  + inner.replace(/\s+/g, ' ').replace(/<br\s*\/?>|<\/(p|div|li|h[1-6])>|<\/?(ul|ol|blockquote)\b[^>]*>/gi, PART).replace(/<li[^>]*>/gi, ' ');

/** The lines inside a cell, parted by commas. */
const joinParts = (text: string) => text.split(PART).map((part) => part.trim()).filter(Boolean).join(', ');
const cellsOf = (line: string) => line.split(/[\u0001\u0002]/).map(joinParts);
const isRow = (line: string | undefined) => line !== undefined && /[\u0001\u0002]/.test(line);
/** A table's row as words: "Length: 20 cm" in a table of names and values, "S · 20 cm · 100 g" in a wider one. An empty cell stays visible. */
function rowWords(line: string, wide: boolean): string {
  const [before = '', ...cells] = cellsOf(line);
  const pair = !wide && cells.length === 2 && line.includes(CELL) && cells[0] && cells[1];
  const words = !cells.some(Boolean) ? '' : pair ? `${cells[0]!.replace(/\s*:$/, '')}: ${cells[1]}`
    : cells.length > 2 ? cells.map((cell) => cell || '–').join(' · ') : cells.filter(Boolean).join(' · ');
  return `${before} ${words}`.trim();
}
/** Turns the rows of each table into words. A short row of a wide table is not a name with its value. */
function readRows(lines: string[]): string[] {
  for (let start = 0; start < lines.length; start++) {
    if (!isRow(lines[start])) continue;
    let end = start;
    while (isRow(lines[end])) end++;
    const wide = lines.slice(start, end).some((line) => cellsOf(line).length > 3);
    for (; start < end; start++) lines[start] = rowWords(lines[start]!, wide);
  }
  return lines;
}

/** A shop's HTML (WooCommerce, or ERPNext's through Medusa) as plain text with paragraph breaks kept; never rendered as HTML. */
export function plainText(html: string | undefined, max: number): string {
  const source = startOf(html ?? '', LONGEST), end = source.lastIndexOf('>') + 1;
  // A "<" that no ">" follows opens no tag. Read as one, thousands of them would each be searched to the end.
  const lines = (source.slice(0, end) + source.slice(end).replace(/</g, '&lt;')).replace(/[\u0001-\u0004]/g, '').replace(/<(?![a-z/!])/gi, '&lt;')
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    // Bold words and links sit inside a sentence: a space in their place would part a word from its comma.
    // They go first, because a bold "10³" arrives with the bold inside the power.
    .replace(/<\/?(strong|b|em|i|u|a)(\s[^<>]*)?>/gi, '')
    // "cm²" and "10⁻³" keep their meaning; "1 1/2" keeps its space, or it would read as eleven halves.
    .replace(/<sup\b[^<>]*>\s*([-−–]|&(?:minus|ndash|#8722|#8211);)?(\d+)\s*<\/sup>/gi, (_, minus: string | undefined, number: string) => (minus ? '⁻' : '') + small(RAISED, number))
    .replace(/<sub\b[^<>]*>\s*(\d+)\s*<\/sub>/gi, (_, number: string) => small(LOWERED, number)).replace(/<su[bp]\b[^<>]*>(?=\s*[-−–+.,]?\d)/gi, ' ')
    // Each cell ends where the next one starts, so a table without closing tags reads the same.
    .replace(/<t([dh])\b[^>]*>((?:(?!<\/?t[dhr]\b|<\/?(?:table|thead|tbody|tfoot)\b)[\s\S])*)(?:<\/t[dh]>\s*)?/gi, cellWords)
    .replace(/<\/?table\b[^>]*>/gi, `\n${EDGE}\n`).replace(/<\/?(tr|caption|blockquote)\b[^>]*>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '\n').replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/?su[bp]\b[^<>]*>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#?[a-z0-9]+);/gi, (all, name: string) => ENTITIES[name.toLowerCase()] ?? all)
    .split('\n').map((line) => line.replace(/[ \t\r\f\v]+/g, ' ').trim()).filter(Boolean);
  return readRows(lines).map(joinParts).filter((line) => line && line !== '•' && line !== EDGE).join('\n').slice(0, max).trim();
}

/**
 * A description from Medusa or a connected WooCommerce store, typed as plain text or sent as HTML. In HTML only tags end a
 * paragraph, not line breaks in its source, and "<50 mm" is a size, not a tag.
 */
export function medusaText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  const source = startOf(value, LONGEST).replace(/<(?![a-z/!])/gi, '&lt;');
  const html = /<\/?(p|div|br|ul|ol|li|h[1-6]|table|blockquote)\b/i.test(source);
  // Signs are decoded before the text is cut: "&#8243;" is one letter to a reader, and half of it is none.
  return decodeEntities(plainText(html ? source.replace(/\s+/g, ' ') : source, LONGEST)).split('\n').map((line) => line.trim()).filter(Boolean).join('\n').slice(0, max).trim();
}

/** A text that is too long ends after a whole word, with "…", so nobody reads half a word as a fault. */
export function wholeWords(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1), end = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('\n'));
  return `${(end > 0 ? cut.slice(0, end) : cut).trimEnd()}…`;
}

/** Everything the shop wrote about a product, for its page, up to a length a buyer still reads. */
export const fullText = (value: unknown) => wholeWords(medusaText(value, LONGEST), 4000);

/**
 * A WooCommerce short text for the shelf and the top of a page. It is often a list, and the page shows
 * it nowhere else, so all its lines are kept: "Density: 130% · Length: 30 inches".
 */
export function shortText(value: unknown, max: number): string {
  const lines = medusaText(value, 4000).split('\n').map((line) => line.replace(/^• /, '')).filter(Boolean);
  return wholeWords(lines.reduce((all, line) => (!all ? line : `${all}${/[.!?:;,…]$/.test(all) ? ' ' : ' · '}${line}`), ''), max);
}

/**
 * The first paragraph, for the shelf and the top of a product page: whole words only. A heading or a
 * table says little on a card, so they are passed over when there is anything else.
 */
export function firstParagraph(value: unknown, max: number): string {
  const words = typeof value === 'string' ? startOf(value, LONGEST).replace(/<(h[1-6]|table)\b[^>]*>[\s\S]*?<\/\1>/gi, '<br>') : '';
  const [first = ''] = (medusaText(words, 4000) || medusaText(value, 4000)).split('\n');
  const line = first.replace(/^• /, '');
  return wholeWords(line, max);
}
