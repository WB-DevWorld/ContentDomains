/** The two-step sign-in reminder stays hidden for a week after "Not now". */
export const TWO_STEP_QUIET_MS = 7 * 24 * 60 * 60 * 1000;
export const twoStepKey = (userId: string) => "matlao-two-step-later:" + userId;

/** Nothing stored, something unreadable or a clock that moved back all count as due. */
export function twoStepDue(stored: string | null, now: number): boolean {
  const at = stored === null ? NaN : Number(stored);
  return !Number.isFinite(at) || at > now || now - at >= TWO_STEP_QUIET_MS;
}
