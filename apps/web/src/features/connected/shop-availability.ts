/** Admin › Shop › Availability in words (M-218). The same rule as shopShownIn in apps/api/src/shop/shop-visibility.ts. */
export type Availability = { enabled: boolean; hiddenCountries: string[]; showUnknown: boolean };
export type Country = { code: string; name: string; members: number };

export const plainNames = (names: string[]) => names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names.at(-1);

/** Where the Shop is, in one or two sentences. Names are given while they are few enough to read. */
export function whereShown({ enabled, hiddenCountries, showUnknown }: Availability, countries: Country[]): { title: string; text: string } {
  if (!enabled) return { title: "The Shop is off everywhere", text: "Nobody sees it, in any country. Products, orders and settings are kept." };
  const hidden = countries.filter(country => hiddenCountries.includes(country.code));
  const shown = countries.length - hidden.length;
  const unknown = showUnknown ? "" : " People whose country isn’t known don’t see it either.";
  const unknownToo = showUnknown ? " People whose country isn’t known still see it." : "";
  if (!hidden.length) return { title: "The Shop is on in every country", text: unknown.trim().replace(" either", "") || "Everybody sees it." };
  if (!shown) return { title: "The Shop is hidden in every country", text: showUnknown ? "Only people whose country isn’t known see it." : "Nobody sees it." };
  if (shown <= 5) return { title: "The Shop is on only in " + plainNames(countries.filter(country => !hiddenCountries.includes(country.code)).map(country => country.name)), text: "Hidden in all other countries." + (unknownToo || unknown) };
  return { title: "The Shop is hidden in " + (hidden.length <= 5 ? plainNames(hidden.map(country => country.name)) : hidden.length + " countries"), text: `On in the other ${shown}.` + (unknownToo || unknown) };
}

/** By part of a name or by code. Names that start with it come first. */
export function findCountries(countries: Country[], search: string): Country[] {
  const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const wanted = plain(search.trim());
  if (!wanted) return countries;
  const starts = (country: Country) => plain(country.name).startsWith(wanted) || country.code.toLowerCase() === wanted;
  return [...countries.filter(starts), ...countries.filter(country => !starts(country) && plain(country.name).includes(wanted))];
}

export const sameAvailability = (a: Availability, b: Availability) => a.enabled === b.enabled && a.showUnknown === b.showUnknown
  && a.hiddenCountries.length === b.hiddenCountries.length && a.hiddenCountries.every(code => b.hiddenCountries.includes(code));
