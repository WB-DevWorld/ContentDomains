export type Mention = { handle: string; accountId: string };
export type MentionPart = { text: string; accountId?: string };

/** A comment's text in pieces; each @name the server knows carries the person it leads to (M-146). */
export function mentionParts(text: string, mentions: Mention[] = []): MentionPart[] {
  if (!mentions.length) return [{ text }];
  const people = new Map(mentions.map(mention => [mention.handle.toLowerCase(), mention.accountId]));
  const parts: MentionPart[] = [];
  let from = 0;
  for (const match of text.matchAll(/(^|[^\p{L}\p{N}_@/])@([a-z][a-z0-9_]{2,29})(?![a-z0-9_])/giu)) {
    const accountId = people.get(match[2]!.toLowerCase());
    if (!accountId) continue;
    const start = match.index + match[1]!.length;
    if (start > from) parts.push({ text: text.slice(from, start) });
    from = start + match[2]!.length + 1;
    parts.push({ text: text.slice(start, from), accountId });
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}

/** The most people one comment can mention; the server keeps the same limit. */
export const MAX_MENTIONS = 5;

/** Whether the rest of the text already names as many people as a comment can mention. */
export function mentionsFull(text: string, typing: { start: number; query: string }): boolean {
  const rest = text.slice(0, typing.start) + " " + text.slice(typing.start + typing.query.length + 1);
  return new Set([...rest.matchAll(/(^|[^\p{L}\p{N}_@/])@([a-z][a-z0-9_]{2,29})(?![a-z0-9_])/giu)].map(match => match[2]!.toLowerCase())).size >= MAX_MENTIONS;
}

/** The @name being typed at the caret, once it has two letters; null anywhere else. */
export function mentionBeingTyped(text: string, caret: number): { start: number; query: string } | null {
  const match = /(?:^|[^\p{L}\p{N}_@/])@([a-z][a-z0-9_]{1,29})$/iu.exec(text.slice(0, caret));
  return match ? { start: caret - match[1]!.length - 1, query: match[1]! } : null;
}

/** The text with the chosen handle in place of what was typed, and where the caret goes. */
export function withMention(text: string, start: number, caret: number, handle: string): { text: string; caret: number } {
  const after = text.slice(caret);
  const before = text.slice(0, start) + "@" + handle + (/^\s/.test(after) ? "" : " ");
  return { text: before + after, caret: before.length + (/^\s/.test(after) ? 1 : 0) };
}
