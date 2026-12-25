import { STYLE_CATEGORIES } from './content.policy.js';
import { placeKey } from './place-key.js';

// M-168: how the words of an Explore search are read. People write "braider osu" or
// "hairdresser near me in Madina": every word must match something about a post or service,
// but each may match a different thing (its text, its style, its collection, its author or seller, its place).

/** Words that say nothing about what or where; dropped when other words remain. */
const FILLER = new Set(['a', 'an', 'the', 'and', 'or', 'in', 'at', 'on', 'for', 'of', 'to', 'by', 'with', 'near', 'nearby', 'around', 'me', 'my', 'who', 'does', 'do', 'anywhere', 'worldwide']);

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

/** A word as typed, that word without its accents when it has any, and its forms (any one may match). */
export type SearchWord = { typed: string; plain?: string; forms: string[] };

/** "ọ̀yọ́" is written "oyo" by many people. Only accents may go: a word with other letters stays as it is. */
function withoutAccents(word: string): string | undefined {
  const plain = placeKey(word);
  return plain !== word && /^[a-z0-9]+$/.test(plain) && plain.length === [...word.normalize('NFD').replace(/\p{M}/gu, '')].length ? plain : undefined;
}

/**
 * The words as typed. A word starts with a letter or a number and keeps its accent marks; an
 * emoji and the invisible marks in it are no word ("braids ✂️ tema" is two words, and ™ is not "tm").
 */
export const typedWords = (q: string): string[] =>
  q.replace(/\p{Extended_Pictographic}/gu, ' ').normalize('NFKC').toLowerCase().replace(/[\uFE00-\uFE0F\u20E3]/g, '').match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? [];

/** The words of a search, at most eight. */
export function searchWords(q: string): SearchWord[] {
  const all = typedWords(q);
  const telling = all.filter((word) => !FILLER.has(word));
  return [...new Set(telling.length ? telling : all)].slice(0, 8)
    .map((typed) => {
      const plain = withoutAccents(typed);
      const forms = RELATED.find(([pattern]) => pattern.test(plain ?? typed))?.[1] ?? [...(plain ? [stem(plain) + '*'] : []), stem(typed) + '*'];
      return { typed, ...(plain ? { plain } : {}), forms };
    });
}

/** The same for the word exactly as typed, with or without its accents. */
export const exactQuery = ({ typed, plain }: SearchWord) => (plain ? `(${typed} | ${plain})` : typed);

/** A PostgreSQL 'simple' text query for one word: only letters, numbers and the operators written here. */
export const wordQuery = ({ forms }: SearchWord) => `(${forms.map((form) => (form.endsWith('*') ? `${form.slice(0, -1)}:*` : form)).join(' | ')})`;

/** The style categories one word names ("braider" names Braids). */
export function wordStyles({ forms }: SearchWord): string[] {
  return STYLE_CATEGORIES.filter((style) => style.toLowerCase().split(' ').some((part) =>
    forms.some((form) => (form.endsWith('*') ? part.startsWith(form.slice(0, -1)) : part === form))));
}

/** A word for a style or a trade ("braider", "bob wig", "locs"): never read as a place on its own. */
export const isTradeWord = (word: SearchWord) => wordStyles(word).length > 0 || RELATED.some(([pattern]) => pattern.test(word.plain ?? word.typed));
