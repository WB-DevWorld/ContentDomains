// Phone numbers as people write them at home (M-178, M-236). The API and the web app each hold this
// file, so a number is read the same way before and after it is sent; a test keeps the two the same.

/** Countries whose own way of writing a number is understood. */
type Country = {
  /** The country's calling code. */
  code: string;
  /** What may follow the calling code, or the 0 that replaces it at home. */
  after: RegExp;
  /** What may follow a first 0, where that is less: in Ghana 07… and 08… are somebody else's numbers from abroad. */
  home?: RegExp;
  /** A mobile number typed without its first 0. */
  bare: RegExp;
  example: string;
};
const COUNTRIES: Record<string, Country> = {
  GH: { code: '233', after: /^[1-9]\d{8}$/, home: /^[235]\d{8}$/, bare: /^[235]\d{8}$/, example: '024 123 4567' },
  NG: { code: '234', after: /^(?:[789][01]\d{8}|[1-6]\d{7})$/, bare: /^[789][01]\d{8}$/, example: '0803 123 4567' },
  KE: { code: '254', after: /^(?:[17]\d{8}|[2-6]\d{7,8})$/, bare: /^[17]\d{8}$/, example: '0712 345 678' },
  ZA: { code: '27', after: /^[1-8]\d{8}$/, bare: /^[6-8]\d{8}$/, example: '082 123 4567' },
};

/** A number to show as an example to somebody in this country; null where only the full number is understood. */
export function phoneExample(country: string | null): string | null { return COUNTRIES[country ?? 'GH']?.example ?? null; }

/** What to ask for when a number could not be read. */
export function phoneHint(country: string | null): string {
  const example = phoneExample(country);
  return example ? `like ${example}, or with its country code like +44 7700 900123` : 'with its country code, like +44 7700 900123';
}

/**
 * The number as digits with its calling code, or null when it can't be one. Without + or 00 it is read
 * as a number of `country`, where the person lives; an unknown country is read as Ghana. Somebody
 * living anywhere else types the calling code: a guess could reach a stranger.
 */
export function phoneDigits(value: string, country: string | null): string | null {
  const text = value.trim().replace(/[\s().-]/g, '');
  if (!/^\+?\d+$/.test(text)) return null;
  if (/^(?:\+|00)/.test(text)) {
    const digits = text.replace(/^(?:\+|00)/, '');
    if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
    const known = Object.values(COUNTRIES).find((item) => digits.startsWith(item.code));
    return !known || known.after.test(digits.slice(known.code.length)) ? digits : null;
  }
  const home = COUNTRIES[country ?? 'GH'];
  if (!home) return null;
  if (text.startsWith('0')) return (home.home ?? home.after).test(text.slice(1)) ? home.code + text.slice(1) : null;
  if (home.bare.test(text)) return home.code + text;
  return text.startsWith(home.code) && home.after.test(text.slice(home.code.length)) ? text : null;
}
