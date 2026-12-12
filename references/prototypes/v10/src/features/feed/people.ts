import type { OrganicEntry } from "./organic.ts";
import { getAccount } from "../account/actor.ts";

// Use the authorised feed projection so hidden, withdrawn and blocked posts
// cannot populate the people picker. Several posts can have the same author.
export function feedPeople(visible: OrganicEntry[]) {
  const unique = new Map<
    string,
    { id: string; name: string; kind: OrganicEntry["kind"]; location: string }
  >();
  for (const row of visible) {
    if (unique.has(row.author)) continue;
    const name =
      row.kind === "catalogue"
        ? row.look.maker
        : row.kind === "curated"
          ? row.item.account.name
          : getAccount(row.author).name;
    unique.set(row.author, {
      id: row.author,
      name,
      kind: row.kind,
      location: row.area,
    });
  }
  return Array.from(unique.values());
}
