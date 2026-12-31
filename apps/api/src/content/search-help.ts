import { isTradeWord, searchWords, typedWords, wordStyles } from './search-words.js';

// M-173: help for a search as people type it. "hairdreser who does home service under 200 cedis in Osu"
// asks for a price, a home visit and three words, one of them misspelt. This file reads the price and
// the home visit out of the words, and finds the known word closest to one that matches nothing.

/** Price and visit filters on services, and on posts through the service attached to them. */
export type OfferTerms = { maxPriceMinor: number | null; homeVisits: boolean };
export type ReadSearch = OfferTerms & { q: string; /** The words the price and the home visit were read from. */ said: { price?: string; home?: string } };

const CURRENCY = String.raw`(?:ghs|gh₵|gh¢|ghc|₵|¢|cedis?)`;
const AMOUNT = String.raw`(\d{1,3}(?:,\d{3})+|\d{1,6})(?:\.\d{1,2})?`;
const PRICES = [
  // "under 200", "less than GHS 1,500", "up to 300 cedis". Not "under 18s", "under 5 km" or "under 30 minutes".
  new RegExp(String.raw`(?<![\p{L}\p{N}])(?:under|below|less than|(?:not|no) more than|up to|maximum|max)\s+${CURRENCY}?\s*${AMOUNT}(?:\s*${CURRENCY})?(?![\p{L}\p{N}])(?!\s*(?:km|kilomet|min|hour|hr|day|week|month|year|inch|cm))`, 'iu'),
  // An amount with its currency: "GHS 200", "200 cedis".
  new RegExp(String.raw`(?<![\p{L}\p{N}])${CURRENCY}\s*${AMOUNT}(?:\s*${CURRENCY})?(?![\p{L}\p{N}])`, 'iu'),
  new RegExp(String.raw`(?<![\p{L}\p{N}])${AMOUNT}\s*${CURRENCY}(?![\p{L}\p{N}])`, 'iu'),
];
/** "at home" is left alone: people look for care they can do at home themselves. */
const HOME = /(?<![\p{L}\p{N}])(?:(?:home|house)[\s-]*(?:services?|visits?|calls?)|(?:comes?|coming) to (?:me|you|my (?:home|house|place))|mobile(?=\s+(?:hair|braid|barber|stylist|loctician|salon)))(?![\p{L}\p{N}])/iu;
/** "over 500 cedis" and "from GHS 200" name the least, not the most: there is no such filter, so they stay words. */
const LEAST = new RegExp(String.raw`(?:^|\s)(?:over|above|(?<!(?:not|no) )more than|greater than|at least|from|minimum|min|start(?:s|ing) (?:at|from)|not|no)(?:\s+${CURRENCY})?\s*$`, 'iu');
const OR_MORE = /^\s*(?:(?:(?:and|or)\s+(?:above|over|more|higher|up|upwards)|upwards|minimum|min|plus(?!\s+siz))(?![\p{L}\p{N}])|\+)/iu;
/** The highest price a search can ask for, the same as in parseOfferTerms. */
const MOST_PRICE = 1_000_000;
/** Below this a bare number is more likely an age or a size than a price in cedis. */
const LEAST_BARE_PRICE = 20;

/** Takes a price limit and a home visit out of the words of a search. */
export function readSearch(q: string): ReadSearch {
  let rest = q;
  let maxPriceMinor: number | null = null;
  const said: ReadSearch['said'] = {};
  for (const pattern of PRICES) {
    const found = pattern.exec(rest);
    const amount = Number(found?.[1]?.replace(/,/g, ''));
    if (!found || !amount || (amount < LEAST_BARE_PRICE && !new RegExp(CURRENCY, 'iu').test(found[0]))) continue;
    if (LEAST.test(rest.slice(0, found.index)) || OR_MORE.test(rest.slice(found.index + found[0].length))) break;
    maxPriceMinor = Math.min(amount, MOST_PRICE) * 100;
    said.price = found[0].trim();
    rest = rest.replace(found[0], ' ');
    break;
  }
  const home = HOME.exec(rest);
  if (home) { said.home = home[0].trim(); rest = rest.replace(home[0], ' '); }
  return { q: said.price || said.home ? rest.replace(/\s+/g, ' ').trim() : q, maxPriceMinor, homeVisits: Boolean(home), said };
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

/** Words about the work, not about a person, so that an account called "Cornrow Corner" does not lead a search for cornrows (M-223). */
const WORK_WORDS = new Set(`beauty box boxed cornrowed fix glam hair haircare home lashes locked makeover makeup mua nail nails pedicure manicure henna sew sewin sewn shop spa studio style styles
  fashion tailor tailoring dress cake cakes decor event events photo photography video design interior furniture gifts catering jewellery`.split(/\s+/u).filter(Boolean));
export const isWorkWord = (typed: string) => HAIR_WORDS.has(typed) || WORK_WORDS.has(typed);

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
  const words = typedWords(q);
  const joined: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const pair = words[i]! + (words[i + 1] ?? '');
    if (words[i + 1] && HAIR_WORDS.has(pair)) { joined.push(pair); i++; } else joined.push(words[i]!);
  }
  return joined.length < words.length ? joined.join(' ') : null;
}

/** What Matlao changed to find something, told to the person who searched. */
export type SearchNote = { /** The words searched instead. */ corrected?: string; /** Parts of the search left out because nothing has all of them. */ leftOut?: string[] };
export type SearchAttempt = { q: string; /** What was read from the words and is left out this time. */ drop: ('price' | 'home')[]; note: SearchNote };
/** A search that finds nothing is run again at most this often, before the price and the visit are left out. */
const MOST_TRIES = 4;
/** Comparing spellings takes time, so only this many words are looked at. */
const MOST_FIXES = 4;

/**
 * Other ways to run a search that found nothing, best first: spelled right, then without the words
 * that match nothing, then with fewer words where no one thing matches them all, then without the price
 * and then the home visit it asked for in words. A place Matlao knows is kept, and so is the look or the trade when it is the
 * only one named: braids are no answer to a search for a barber.
 */
export function otherSearches(q: string, unmatched: Set<string>, lists: Iterable<string>[], said: ReadSearch['said'], places = new Set<string>()): SearchAttempt[] {
  const read = searchWords(q);
  const words = read.map((word) => word.typed);
  const core = new Set(read.filter((word) => isTradeWord(word.typed) || word.typed.startsWith('barber') || wordStyles(word).length).map((word) => word.typed));
  const attempts: SearchAttempt[] = [];
  const add = (attempt: SearchAttempt) => {
    if (attempt.q && !attempts.some((other) => other.q === attempt.q && other.drop.join() === attempt.drop.join())) attempts.push(attempt);
  };
  const joined = joinWords(q);
  if (joined) add({ q: joined, drop: [], note: { corrected: joined } });
  const fixes = new Map([...unmatched].slice(0, MOST_FIXES).map((word) => [word, closestWord(word, lists)] as const));
  const fixed = [...fixes.values()].some(Boolean);
  const spelled = words.map((word) => fixes.get(word) ?? word).join(' ');
  if (fixed) add({ q: spelled, drop: [], note: { corrected: spelled } });
  const unknown = words.filter((word) => unmatched.has(word) && !fixes.get(word));
  const known = unknown.some((word) => core.has(word)) ? '' : words.filter((word) => !unknown.includes(word)).map((word) => fixes.get(word) ?? word).join(' ');
  if (unknown.length && known) add({ q: known, drop: [], note: { ...(fixed ? { corrected: known } : {}), leftOut: unknown } });
  // "cornrow styles for kids": each word matches something, but no one thing matches both.
  if (!unknown.some((word) => core.has(word))) {
    const left = words.filter((word) => !unknown.includes(word));
    // "ghana" is a kind of braid and a country: where it means the place it is kept like one.
    const isLook = (word: string) => !places.has(word) && (core.has(word) || HAIR_WORDS.has(fixes.get(word) ?? word));
    const extras = left.filter((word) => !isLook(word) && !places.has(word));
    const looks = left.filter(isLook);
    const without = (dropped: string[]) => {
      const kept = left.filter((word) => !dropped.includes(word)).map((word) => fixes.get(word) ?? word).join(' ');
      if (dropped.length) add({ q: kept, drop: [], note: { ...(fixed ? { corrected: kept } : {}), leftOut: [...unknown, ...dropped] } });
    };
    if (looks.length) without(extras);
    const styles = new Map(read.map((word) => [word.typed, wordStyles(word)] as const));
    const weight = (word: string) => (OCCASION.test(word) ? 0 : core.has(word) ? 2 : 1);
    // "silk press" is one look: its words are not left out one by one.
    const alone = looks.filter((word) => !looks.some((other) => other !== word && styles.get(word)?.some((style) => styles.get(other)?.includes(style))));
    // "ghana" without its braids would be everything in the country.
    const tellsAlone = (word: string) => looks.some((other) => other !== word && other !== 'ghana');
    if (looks.length > 1) for (const word of [...alone].sort((a, b) => weight(a) - weight(b)).filter(tellsAlone).slice(0, 3)) without([...extras, word]);
  }
  attempts.splice(MOST_TRIES);
  const all = known || spelled;
  const drops: ('price' | 'home')[][] = [...(said.price ? [['price' as const]] : []), ...(said.home ? [['home' as const]] : []), ...(said.price && said.home ? [['price' as const, 'home' as const]] : [])];
  for (const drop of drops) add({ q: all, drop, note: { ...(fixed ? { corrected: all } : {}), leftOut: [...(known ? unknown : []), ...drop.map((part) => said[part]!)] } });
  return attempts;
}
