/** What Studio fills in by itself, so a first post takes about two minutes (M-174). */

/** The collection the server makes with a member's first post when they chose none. */
export const OWN_WORK_COLLECTION = "My work";

type Named = { id: string; name: string };
/** The collection a post goes in when none is chosen, if the account already has it. */
export function ownWorkCollection<T extends Named>(collections: T[]): T | undefined {
  return collections.find(item => item.name.trim().toLowerCase() === OWN_WORK_COLLECTION.toLowerCase());
}

/** Files picked together: at most `room` photos and clips, and every recording. The order stays. */
export function pickForPost<T>(files: T[], room: number, kindOf: (file: T) => string | undefined): T[] {
  let left = room;
  return files.filter(file => {
    const kind = kindOf(file);
    if (kind !== "image" && kind !== "video") return true;
    return left-- > 0;
  });
}

/** New uploads join the photos and clips already chosen, once each and never past the limit. */
export function addToPost(chosen: string[], added: string[], limit: number): string[] {
  return [...new Set([...chosen, ...added])].slice(0, Math.max(limit, chosen.length));
}

/** A file from the library, or the one just sent while the library list still catches up. */
export function withNewUploads<T extends { id: string }>(library: T[], added: T[]): T[] {
  const known = new Set(library.map(item => item.id));
  return [...added.filter(item => !known.has(item.id)), ...library];
}
