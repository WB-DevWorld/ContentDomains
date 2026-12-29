// A neutral mark for "the same person as before" on this device (EA-187). It holds no name, email or
// member id: a random number, and a short sum over that number and the id. The same person gives the
// same sum again; nobody can read the id back from it.

function sum(text: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let at = 0; at < text.length; at++) {
    const char = text.charCodeAt(at);
    a = Math.imul(a ^ char, 2654435761); b = Math.imul(b ^ char, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
export function markOf(person: string): string {
  const salt = Array.from(crypto.getRandomValues(new Uint32Array(2)), part => part.toString(36)).join("");
  return `${salt}.${sum(salt + person)}`;
}
export function isMarkOf(mark: unknown, person: string): boolean {
  if (typeof mark !== "string") return false;
  const [salt, made] = mark.split(".");
  return Boolean(salt && made) && sum(salt + person) === made;
}
