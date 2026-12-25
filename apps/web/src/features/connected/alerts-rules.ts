// Admin > Alerts (M-172): the small rules of the page, apart so they can be tested.
export type AlertPart = { name: string; label: string; state: "ok" | "failed"; detail: string; heardAt: string; okAt: string | null };

/** What someone typed, one address on each line or with commas, as the server stores it. */
export function splitEmails(text: string): string[] {
  return [...new Set(text.split(/[\s,;]+/).map(item => item.trim().toLowerCase()).filter(Boolean))];
}

/** Anyone who knows the topic can read it, so it is made at random (about 95 bits) and easy to type. */
export function newPhoneTopic(random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array = bytes => crypto.getRandomValues(bytes)): string {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789a"; // 32 places, none easily misread
  const bytes = random(new Uint8Array(19));
  return "matlao-" + Array.from(bytes, byte => letters[byte % 32]).join("");
}

export function partState(part: AlertPart): string {
  return part.state === "ok" ? "Working" : `Failed${part.detail ? `: ${part.detail}` : ""}`;
}
