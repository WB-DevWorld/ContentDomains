// Numbers typed by people, apart from React so tests import it (M-196).
//
// A browser's own number box drops what it can't read without a word: "12,50" became 1250,
// "2,5" became 25, "-5" became 5 and an empty box became 0. Here a comma may only separate
// thousands (never after a leading 0, as in "0,065"), and anything unclear is refused with a sentence instead of guessed.
export type NumberRules = { min?: number; max?: number; /** Digits allowed after the point; 0 means whole numbers. */ decimals?: number; /** An empty box is an answer of its own, such as "no limit". */ optional?: boolean };
export type NumberRead = { value: number | null; issue: "" } | { value: number; issue: string };

const said = (value: number) => value.toLocaleString("en-GB", { maximumFractionDigits: 6 });

/** The number meant by `typed`, or NaN with a sentence that says how to write it. */
export function readNumber(typed: string, { min = 0, max, decimals = 0, optional = false }: NumberRules = {}): NumberRead {
  const no = (issue: string): NumberRead => ({ value: NaN, issue });
  const text = typed.trim();
  if (!text) return optional ? { value: null, issue: "" } : no("Enter a number.");
  if (!/^(\d+|[1-9]\d{0,2}(,\d{3})+)(\.\d+)?$/.test(text)) {
    if (/^-/.test(text)) return no(`Enter ${said(min)} or more.`);
    if (/^\d+,\d+$/.test(text)) return no(decimals ? `Use a point: ${text.replace(",", ".")}` : "Enter a whole number.");
    return no(decimals ? "Enter a number such as 12.50." : "Enter a whole number.");
  }
  const plain = text.replace(/,/g, "");
  const after = plain.split(".")[1]?.replace(/0+$/, "").length ?? 0;
  if (after > decimals) return no(decimals ? `Use at most ${decimals} digits after the point.` : "Enter a whole number.");
  const value = Number(plain);
  if (value < min) return no(`Enter ${said(min)} or more.`);
  if (max !== undefined && value > max) return no(`Enter ${said(max)} or less.`);
  return { value, issue: "" };
}
