// Keep the stored field name so existing drafts and published posts retain their credits.
export const creditError = "Enter a name for the credit or choose ‘No credit’.";
export type StylingCredit = { kind: "self" } | { kind: "other"; name: string };

// Unspecified is a deliberate valid choice and is also the legacy default.
export function validStylingCredit(credit: StylingCredit | undefined) {
  if (!credit || credit.kind === "self") return true;
  return (
    credit.kind === "other" &&
    typeof credit.name === "string" &&
    credit.name.trim().length > 0 &&
    credit.name.trim().length <= 100
  );
}
export function creditName(
  credit: StylingCredit | undefined,
  publisher: string,
) {
  if (!credit || !validStylingCredit(credit)) return "";
  return credit.kind === "self" ? publisher : credit.name.trim();
}
