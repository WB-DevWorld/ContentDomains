import type { Session } from "./contracts";

// Where Matlao suggests an organisation to somebody who posts or sells for a business (M-241).
// It is always a suggestion: a person who works under their own name stays as they are.
export type HintPlace = "joined" | "offer" | "plans";
export const ORGANIZATION_HINT: Record<HintPlace, { text: string; action: string }> = {
  joined: { text: "Here for a salon, business, school or team?", action: "Give it a page of its own" },
  offer: { text: "Is this from a salon, business or team? Add it as an organisation first: then its products, services and reviews belong to it, and several people can look after them.", action: "Add an organisation" },
  plans: { text: "Paying for a business? Add it as an organisation before you choose its plan. A plan stays with the account that pays for it, and team seats are only for organisations.", action: "Add an organisation" },
};
export const ORGANIZATIONS_PATH = "/account/#organizations";

/** Only somebody acting as themselves, and only where organisations are switched on. */
export function suggestsOrganization(session: Pick<Session, "account" | "capabilities"> | null | undefined): boolean {
  return session?.capabilities.organizations === true && session.account.kind === "personal" && !session.account.managed;
}
