import { decodeEntities } from './stores.js';

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#8217': '’', '#8216': '‘', '#8220': '“', '#8221': '”', '#8211': '–', '#8212': '—', '#8230': '…' };
// Marks where a table's cell starts while its row is read; no shop text contains them.
const CELL = '\u0001', HEAD = '\u0002';
const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹', LOWERED = '₀₁₂₃₄₅₆₇₈₉';
const digits = (set: string) => (_: string, number: string) => [...number].map((n) => set[Number(n)]).join('');

/** What one table cell says, on one line. Lines inside it are parted by commas. */
const cellWords = (_: string, kind: string, inner: string) => (kind.toLowerCase() === 'h' ? HEAD : CELL)
  + inner.replace(/<br\s*\/?>|<\/(p|div|li|h[1-6])>/gi, '\n').replace(/<li[^>]*>/gi, ' ').split('\n').map((part) => part.trim()).filter(Boolean).join(', ');

/** A table's row as words: "Length: 20 cm" for a name and its value, "S · 20 cm · 100 g" for more. An empty cell stays visible. */
function rowWords(line: string): string {
  if (!line.includes(CELL) && !line.includes(HEAD)) return line;
  const heading = !line.includes(CELL);
  const cells = line.split(/[\u0001\u0002]/).slice(1).map((cell) => cell.trim());
  if (!cells.some(Boolean)) return '';
  if (cells.length === 2 && !heading && cells[0] && cells[1]) return `${cells[0].replace(/\s*:$/, '')}: ${cells[1]}`;
  return cells.length > 2 ? cells.map((cell) => cell || '–').join(' · ') : cells.filter(Boolean).join(' · ');
}

/** A shop's HTML (WooCommerce, or ERPNext's through Medusa) as plain text with paragraph breaks kept; never rendered as HTML. */
export function plainText(html: string | undefined, max: number): string {
  return (html ?? '').replace(/[\u0001\u0002]/g, '')
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<sup>(\d+)<\/sup>/gi, digits(RAISED)).replace(/<sub>(\d+)<\/sub>/gi, digits(LOWERED))
    // Each cell ends where the next one starts, so a table without closing tags reads the same.
    .replace(/<t([dh])\b[^>]*>((?:(?!<\/?t[dhr]\b|<\/?(?:table|thead|tbody|tfoot)\b)[\s\S])*)(?:<\/t[dh]>\s*)?/gi, cellWords)
    .replace(/<\/?(tr|table|caption|blockquote)\b[^>]*>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '\n').replace(/<li[^>]*>/gi, '\n• ')
    // Bold words and links sit inside a sentence: a space in their place would part a word from its comma.
    .replace(/<\/?(strong|b|em|i|u|a|span|sub|sup)(\s[^>]*)?>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#?[a-z0-9]+);/gi, (all, name: string) => ENTITIES[name.toLowerCase()] ?? all)
    .split('\n').map((line) => rowWords(line.replace(/[ \t\r\f\v]+/g, ' ').trim())).filter((line) => line && line !== '•').join('\n')
    .slice(0, max).trim();
}

/**
 * A Medusa description, typed as plain text or sent by ERPNext as HTML. In HTML only tags end a
 * paragraph, not line breaks in its source, and "<50 mm" is a size, not a tag.
 */
export function medusaText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  const source = value.slice(0, 20_000).replace(/<(?![a-z/!])/gi, '&lt;');
  const html = /<\/?(p|div|br|ul|ol|li|h[1-6]|table|blockquote)\b/i.test(source);
  return decodeEntities(plainText(html ? source.replace(/\s+/g, ' ') : source, max));
}

/**
 * The first paragraph, for the shelf and the top of a product page: whole words only. A heading or a
 * table says little on a card, so they are passed over when there is anything else.
 */
export function firstParagraph(value: unknown, max: number): string {
  const words = typeof value === 'string' ? value.slice(0, 20_000).replace(/<(h[1-6]|table)\b[^>]*>[\s\S]*?<\/\1>/gi, '<br>') : '';
  const [first = ''] = (medusaText(words, 4000) || medusaText(value, 4000)).split('\n');
  const line = first.replace(/^• /, '');
  if (line.length <= max) return line;
  const cut = line.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : cut.length)}…`;
}
