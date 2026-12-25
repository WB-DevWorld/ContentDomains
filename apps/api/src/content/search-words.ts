import { STYLE_CATEGORIES } from './content.policy.js';

// M-168: how the words of an Explore search are read. People write "braider osu" or
// "hairdresser near me in Madina": every word must match something about a post or service,
// but each may match a different thing (its text, its style, its collection, its author or seller, its place).

/** Words that say nothing about what or where; dropped when other words remain. */
const FILLER = new Set(['a', 'an', 'the', 'and', 'or', 'in', 'at', 'on', 'for', 'of', 'to', 'by', 'with', 'near', 'nearby', 'around', 'me', 'my', 'who', 'does', 'do']);

/** Trade words whose posts and services use other words. A trailing * matches the start of a word. */
const RELATED: [RegExp, string[]][] = [
  [/^(?:locs?|dreads?|dreadlocks?|locticians?)$/, ['loc', 'locs', 'dread*', 'loctician*']],
  [/^wea(?:ve|ves|ver|vers|ving|vings|von|vons)$/, ['weav*']],
  [/^barber(?:s|ing|shop|shops)?$/, ['barber*', 'haircut*', 'fade*']],
  [/^(?:hair)?(?:stylists?|dressers?|dressing)$/, ['stylist*', 'hairstylist*', 'hairdress*', 'salon*']],
  [/^wigs?$/, ['wig', 'wigs', 'wigmak*']],
];

/** "braider", "braiding", "braided" and "braids" all start with "braid". Short words stay whole. */
function stem(word: string): string {
  const cut = /^(\p{L}{5,}?)(?:ings?|ers?|ed)$/u.exec(word)?.[1] ?? /^(\p{L}{4,}[^s\P{L}])s$/u.exec(word)?.[1];
  return cut ?? word;
}

/** The words of a search as forms (any one may match), at most eight words. */
export function searchWords(q: string): string[][] {
  const all = q.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const telling = all.filter((word) => !FILLER.has(word));
  return [...new Set(telling.length ? telling : all)].slice(0, 8)
    .map((word) => RELATED.find(([pattern]) => pattern.test(word))?.[1] ?? [stem(word) + '*']);
}

/** A PostgreSQL 'simple' text query for one word: only letters, numbers and the operators written here. */
export const wordQuery = (forms: string[]) => `(${forms.map((form) => (form.endsWith('*') ? `${form.slice(0, -1)}:*` : form)).join(' | ')})`;

/** The same word matched whole, for place names: "osu" is Osu, not every place in Osun State. */
export const exactWordQuery = (forms: string[]) => `(${forms.map((form) => form.replace('*', '')).join(' | ')})`;

/** The style categories one word names ("braider" names Braids). */
export function wordStyles(forms: string[]): string[] {
  return STYLE_CATEGORIES.filter((style) => style.toLowerCase().split(' ').some((part) =>
    forms.some((form) => (form.endsWith('*') ? part.startsWith(form.slice(0, -1)) : part === form))));
}
