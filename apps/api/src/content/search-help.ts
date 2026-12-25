import { isTradeWord, searchWords, wordStyles } from './search-words.js';

// M-173: help for a search as people type it. "hairdreser who does home service under 200 cedis in Osu"
// asks for a price, a home visit and three words, one of them misspelt. This file reads the price and
// the home visit out of the words, and finds the known word closest to one that matches nothing.

/** Price and visit filters on services, and on posts through the service attached to them. */
export type OfferTerms = { maxPriceMinor: number | null; homeVisits: boolean };
export type ReadSearch = OfferTerms & { q: string; /** The words the price and the home visit were read from. */ said: string[] };

const CURRENCY = String.raw`(?:ghs|gh₵|gh¢|ghc|₵|¢|cedis?)`;
const AMOUNT = String.raw`(\d{1,3}(?:,\d{3})+|\d{1,6})(?:\.\d{1,2})?`;
const PRICES = [
  // "under 200", "less than GHS 1,500", "up to 300 cedis". Not "under 18s", "under 5 km" or "under 30 minutes".
  new RegExp(String.raw`(?<![\p{L}\p{N}])(?:under|below|less than|not more than|up to|maximum|max)\s+${CURRENCY}?\s*${AMOUNT}(?:\s*${CURRENCY})?(?![\p{L}\p{N}])(?!\s*(?:km|kilomet|min|hour|hr|day|week|month|year|inch|cm))`, 'iu'),
  // An amount with its currency: "GHS 200", "200 cedis".
  new RegExp(String.raw`(?<![\p{L}\p{N}])${CURRENCY}\s*${AMOUNT}(?![\p{L}\p{N}])`, 'iu'),
  new RegExp(String.raw`(?<![\p{L}\p{N}])${AMOUNT}\s*${CURRENCY}(?![\p{L}\p{N}])`, 'iu'),
];
/** "at home" is left alone: people look for care they can do at home themselves. */
const HOME = /(?<![\p{L}\p{N}])(?:(?:home|house)[\s-]*(?:services?|visits?|calls?)|(?:comes?|coming) to (?:me|you|my (?:home|house|place))|mobile(?=\s+(?:hair|braid|barber|stylist|loctician|salon)))(?![\p{L}\p{N}])/iu;
/** Below this a bare number is more likely an age or a size than a price in cedis. */
const LEAST_BARE_PRICE = 20;

/** Takes a price limit and a home visit out of the words of a search. */
export function readSearch(q: string): ReadSearch {
  let rest = q;
  let maxPriceMinor: number | null = null;
  const said: string[] = [];
  for (const pattern of PRICES) {
    const found = pattern.exec(rest);
    const amount = Number(found?.[1]?.replace(/,/g, ''));
    if (!found || !amount || (amount < LEAST_BARE_PRICE && !new RegExp(CURRENCY, 'iu').test(found[0]))) continue;
    maxPriceMinor = amount * 100;
    said.push(found[0].trim());
    rest = rest.replace(found[0], ' ');
    break;
  }
  const home = HOME.exec(rest);
  if (home) { said.push(home[0].trim()); rest = rest.replace(home[0], ' '); }
  return { q: said.length ? rest.replace(/\s+/g, ' ').trim() : q, maxPriceMinor, homeVisits: Boolean(home), said };
}

/**
 * Words people use about hair, spelled right. A search word on this list is never "corrected", and a
 * word that matches nothing is compared with it first.
 */
export const HAIR_WORDS = new Set(`afro attachment bald balayage bangs barber barbering beads beard blowout blowdry bob boxbraids braid braider braiders braiding braids
  bridal bride bun butterfly child children closure colour color coils cornrow cornrows crochet curls curly cut cuts didi dread dreadlock dreadlocks dreads dye extensions fade fades
  faux feedin frontal fringe fulani funeral ghana girls graduation haircut haircuts hairdresser hairdressing hairline hairstyle hairstylist highlights hairpiece installation
  invisible jumbo kids kinky knotless ladies lemonade loctician locks locs lowcut mens micro mohawk natural nubian party passion perm pixie plait plaits plaiting ponytail
  protective puff rasta relaxer retouch retwist salon school senegalese shampoo shave silk sisterlocks spring steaming stitch straight straightening styling stylist
  treatment trim twist twists undercut wash waves weave weaves weaving weavon wedding wigs`.split(/\s+/u).filter(Boolean));

/** Who the hair is for or what it is for: left out before the look itself. */
const OCCASION = /^(?:kids?|child(?:ren)?s?|girls?|boys?|mens?|ladies|bridal|bride|wedding|party|school|graduation|funeral)$/;

/** How many letters may differ. Three-letter words are never guessed. */
function allowed(word: string, candidate: string): number {
  if (word.length < 4) return 0;
  if (word.length < 6) return 1;
  // At six letters two changes already join unrelated words, so the start must agree.
  return word.length > 6 || word[0] === candidate[0] ? 2 : 1;
}

/** Letters to add, remove, change or swap; more than `limit` returns limit + 1. */
function distance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j]!, before[j - 2]! + 1);
    }
    if (Math.min(...row) > limit) return limit + 1;
    before = last; last = row;
  }
  return last[b.length]!;
}

/** The known word closest to one that matches nothing. Earlier lists win a tie. Null when it is spelled right or nothing is close. */
export function closestWord(word: string, lists: Iterable<string>[]): string | null {
  let best: { word: string; score: number } | null = null;
  for (const [rank, list] of lists.entries()) {
    for (const candidate of list) {
      if (candidate === word) return null;
      if (candidate.length < 3) continue;
      const limit = allowed(word, candidate);
      const changes = limit ? distance(word, candidate, limit) : 1;
      if (changes > limit) continue;
      const score = changes * 10 + rank * 2 + (candidate[0] === word[0] ? 0 : 1);
      if (!best || score < best.score || (score === best.score && candidate < best.word)) best = { word: candidate, score };
    }
  }
  return best?.word ?? null;
}

/** "corn rows" and "dread locks" are one word here. Null when nothing was joined. */
export function joinWords(q: string): string | null {
  const words = q.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const joined: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const pair = words[i]! + (words[i + 1] ?? '');
    if (words[i + 1] && HAIR_WORDS.has(pair)) { joined.push(pair); i++; } else joined.push(words[i]!);
  }
  return joined.length < words.length ? joined.join(' ') : null;
}

/** What Matlao changed to find something, told to the person who searched. */
export type SearchNote = { /** The words searched instead. */ corrected?: string; /** Parts of the search left out because nothing matches them. */ leftOut?: string[] };
export type SearchAttempt = { q: string; keepTerms: boolean; note: SearchNote };

/**
 * Other ways to run a search that found nothing, best first: spelled right, then without the words
 * that match nothing, then with fewer words where no one thing matches them all, then without the price
 * or home visit it asked for in words. The place is kept, and so is the look or the trade when it is the
 * only one named: braids are no answer to a search for a barber.
 */
export function otherSearches(q: string, unmatched: Set<string>, lists: Iterable<string>[], said: string[], places = new Set<string>()): SearchAttempt[] {
  const read = searchWords(q);
  const words = read.map((word) => word.typed);
  const core = new Set(read.filter((word) => isTradeWord(word.typed) || word.typed.startsWith('barber') || wordStyles(word).length).map((word) => word.typed));
  const attempts: SearchAttempt[] = [];
  const add = (attempt: SearchAttempt) => {
    if (attempt.q && !attempts.some((other) => other.q === attempt.q && other.keepTerms === attempt.keepTerms)) attempts.push(attempt);
  };
  const joined = joinWords(q);
  if (joined) add({ q: joined, keepTerms: true, note: { corrected: joined } });
  const fixes = new Map([...unmatched].map((word) => [word, closestWord(word, lists)] as const));
  const fixed = [...fixes.values()].some(Boolean);
  const spelled = words.map((word) => fixes.get(word) ?? word).join(' ');
  if (fixed) add({ q: spelled, keepTerms: true, note: { corrected: spelled } });
  const unknown = words.filter((word) => unmatched.has(word) && !fixes.get(word));
  const known = unknown.some((word) => core.has(word)) ? '' : words.filter((word) => !unknown.includes(word)).map((word) => fixes.get(word) ?? word).join(' ');
  if (unknown.length && known) add({ q: known, keepTerms: true, note: { ...(fixed ? { corrected: known } : {}), leftOut: unknown } });
  // "cornrow styles for kids": each word matches something, but no one thing matches both.
  if (!unknown.some((word) => core.has(word))) {
    const left = words.filter((word) => !unknown.includes(word));
    const isLook = (word: string) => core.has(word) || HAIR_WORDS.has(fixes.get(word) ?? word);
    const extras = left.filter((word) => !isLook(word) && !places.has(word));
    const looks = left.filter(isLook);
    const without = (dropped: string[]) => {
      const kept = left.filter((word) => !dropped.includes(word)).map((word) => fixes.get(word) ?? word).join(' ');
      if (dropped.length) add({ q: kept, keepTerms: true, note: { ...(fixed ? { corrected: kept } : {}), leftOut: [...unknown, ...dropped] } });
    };
    if (looks.length) without(extras);
    const styles = new Map(read.map((word) => [word.typed, wordStyles(word)] as const));
    const weight = (word: string) => (OCCASION.test(word) ? 0 : core.has(word) ? 2 : 1);
    // "silk press" is one look: its words are not left out one by one.
    const alone = looks.filter((word) => !looks.some((other) => other !== word && styles.get(word)?.some((style) => styles.get(other)?.includes(style))));
    if (looks.length > 1) for (const word of [...alone].sort((a, b) => weight(a) - weight(b)).slice(0, 3)) without([...extras, word]);
  }
  if (said.length) {
    const all = known || spelled;
    add({ q: all, keepTerms: false, note: { ...(fixed ? { corrected: all } : {}), leftOut: [...(known ? unknown : []), ...said] } });
  }
  return attempts;
}
