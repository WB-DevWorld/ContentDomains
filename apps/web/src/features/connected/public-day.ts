/**
 * A day as public pages show it: "28 December 2026". The server writes these pages before the
 * browser does, so the words must not depend on the language or time zone of either one.
 */
export function publicDay(value?: string) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(value));
}
