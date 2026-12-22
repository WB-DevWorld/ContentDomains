/** "Braids", "Braids and Locs", "Braids, Locs and Wigs". */
export function listText(names: string[]): string {
  return names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
}
