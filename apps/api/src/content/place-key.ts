/**
 * Place search keys (M-088). Folds accents (including Ghanaian ɛ, ɔ, ŋ and Nigerian ẹ, ọ, ṣ),
 * lowercases and turns every run of other characters into one space, exactly as the
 * places_search_keys trigger from migration 0055 does for stored rows. The key is made here,
 * not in SQL, because the API's database role may not execute Matlao functions.
 */
export const FOLD_FROM = 'ÀÁÂÃÄÅàáâãäåĀāĂăĄąÇçĆćĈĉĊċČčĎďĐđÈÉÊËèéêëĒēĔĕĖėĘęĚěĜĝĞğĠġĢģĤĥĦħÌÍÎÏìíîïĨĩĪīĬĭĮįİıĴĵĶķĹĺĻļĽľĿŀŁłÑñŃńŅņŇňŊŋÒÓÔÕÖØòóôõöøŌōŎŏŐőƆɔŔŕŖŗŘřŚśŜŝŞşŠšȘșŢţȚțŤťŦŧÙÚÛÜùúûüŨũŪūŬŭŮůŰűŲųŴŵÝýÿŶŷŸŹźŻżŽžƐɛƊɗƁɓƘƙẸẹỌọṢṣ';
export const FOLD_TO = 'AAAAAAaaaaaaAaAaAaCcCcCcCcCcDdDdEEEEeeeeEeEeEeEeEeGgGgGgGgHhHhIIIIiiiiIiIiIiIiIiJjKkLlLlLlLlLlNnNnNnNnNnOOOOOOooooooOoOoOoOoRrRrRrSsSsSsSsSsTtTtTtTtUUUUuuuuUuUuUuUuUuUuWwYyyYyYZzZzZzEeDdBbKkEeOoSs';
/** Combining accent marks (U+0300 to U+036F), dropped: "Ọ̀yọ́" typed with separate marks is "oyo". */
export const FOLD_DROP = Array.from({ length: 0x70 }, (_, index) => String.fromCharCode(0x300 + index)).join('');
const fold = new Map<string, string>([...[...FOLD_FROM].map((letter, index) => [letter, [...FOLD_TO][index]!] as [string, string]), ...[...FOLD_DROP].map((mark) => [mark, ''] as [string, string])]);

export function placeKey(value: unknown) {
  return [...String(value ?? '')].map((letter) => fold.get(letter) ?? letter).join('').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
