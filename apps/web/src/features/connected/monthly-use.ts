// This month's use of the plan's allowances (M-146), apart from React so tests import it.
export type Used = { used: number; limit: number };
export type MonthlyUse = { narrationMinutes: Used; articles: Used; videos: Used; resetsAt: string };

/** What Studio says about narration, only once it matters: the recording does not fit, or a quarter or less is left. */
export function narrationNote(use: MonthlyUse | null | undefined, seconds?: number): { text: string; blocked: boolean } | null {
  if (!use) return null;
  const { used, limit } = use.narrationMinutes;
  const left = Math.max(0, limit - used);
  const whole = Math.floor(left);
  const words = whole >= 1 ? `about ${whole} ${whole === 1 ? "minute" : "minutes"}` : "less than a minute";
  if (seconds !== undefined && seconds / 60 > left + 0.05) return { blocked: true, text: `This recording is longer than the narration left on your plan this month (${words} of ${limit}). Choose a shorter one.` };
  return left <= limit / 4 ? { blocked: false, text: `You have ${words} of narration left this month, of ${limit}.` } : null;
}
export const articlesSpent = (use: MonthlyUse | null | undefined) => Boolean(use && use.articles.used >= use.articles.limit);
