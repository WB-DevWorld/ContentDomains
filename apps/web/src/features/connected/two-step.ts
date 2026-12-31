/** The two-step sign-in reminder stays hidden for a week after "Not now". */
export const TWO_STEP_QUIET_MS = 7 * 24 * 60 * 60 * 1000;
export const twoStepKey = (userId: string) => "matlao-two-step-later:" + userId;

/** Nothing stored, something unreadable or a clock that moved back all count as due. */
export function twoStepDue(stored: string | null, now: number): boolean {
  const at = stored === null ? NaN : Number(stored);
  return !Number.isFinite(at) || at > now || now - at >= TWO_STEP_QUIET_MS;
}

/** Sets it up at AccessLobby in this tab, then returns to this page (M-225). */
export const twoStepPath = (here: string) => "/api/auth/two-step?returnTo=" + encodeURIComponent(here);

const OUTCOMES = ["on", "cancelled", "other", "unknown"] as const;
export type TwoStepOutcome = typeof OUTCOMES[number];

/** Reads how the set-up ended from the address, and gives the address without it. */
export function takeTwoStepOutcome(address: string): { outcome: TwoStepOutcome | null; rest: string } {
  const url = new URL(address);
  const outcome = OUTCOMES.find(value => value === url.searchParams.get("two_step")) ?? null;
  url.searchParams.delete("two_step");
  return { outcome, rest: url.pathname + url.search + url.hash };
}

/** Anybody can write an address, so "on" is only said when the server says it too. */
export function twoStepMessage(outcome: TwoStepOutcome | null, set: boolean): string {
  if (outcome === "on" && set) return "Two-step sign-in is on. We’ll ask for a code the next time you sign in.";
  if (outcome === "other") return "Somebody else finished that on AccessLobby, so nothing changed for your account here. Turn it on again and sign in there as yourself.";
  if (outcome === "on" || outcome === "unknown") return "We couldn’t confirm that two-step sign-in is on. You can try again, or look at your settings on AccessLobby.";
  return "";
}
