const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#8217': '’', '#8216': '‘', '#8220': '“', '#8221': '”', '#8211': '–', '#8212': '—', '#8230': '…' };
/** A shop's HTML (WooCommerce, or ERPNext's through Medusa) as plain text with paragraph breaks kept; never rendered as HTML. */
export function plainText(html: string | undefined, max: number): string {
  return (html ?? '')
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '\n').replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#?[a-z0-9]+);/gi, (all, name: string) => ENTITIES[name.toLowerCase()] ?? all)
    .split('\n').map((line) => line.replace(/[ \t\r\f\v]+/g, ' ').trim()).filter(Boolean).join('\n')
    .slice(0, max).trim();
}

/** The first paragraph, for the shelf and the top of a product page: whole words only. */
export function firstParagraph(html: string | undefined, max: number): string {
  const [line = ''] = plainText(html, 4000).split('\n');
  if (line.length <= max) return line;
  const cut = line.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : cut.length)}…`;
}
