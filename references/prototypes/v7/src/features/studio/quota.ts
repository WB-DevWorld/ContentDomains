import type { Plan } from "../matlao/policy.ts";

export const monthlyVideoUses: Record<Plan, number> = {
  Free: 10,
  Basic: 10,
  Plus: 10,
  Pro: 30,
  Max: 80,
  Ultra: 160,
};
export type VideoLedger = { anchor: number; period: number; used: number };

// A shorter month clips the renewal day; March still uses the original anchor day.
export function videoPeriod(anchor: number, now: number) {
  const start = new Date(anchor),
    point = new Date(now);
  function boundary(year: number, month: number) {
    const end = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return Date.UTC(
      year,
      month,
      Math.min(start.getUTCDate(), end),
      start.getUTCHours(),
      start.getUTCMinutes(),
      start.getUTCSeconds(),
      start.getUTCMilliseconds(),
    );
  }
  const year = point.getUTCFullYear(),
    month = point.getUTCMonth();
  const current = boundary(year, month);
  return now >= current ? current : boundary(year, month - 1);
}
export function currentVideoLedger(
  stored: VideoLedger | undefined,
  now: number,
  history: { createdAt: number; mediaKind: string }[],
) {
  const anchor =
    stored?.anchor ??
    history.reduce((oldest, post) => Math.min(oldest, post.createdAt), now);
  const period = videoPeriod(anchor, now);
  if (stored)
    return { anchor, period, used: stored.period === period ? stored.used : 0 };
  return {
    anchor,
    period,
    used: history.filter(
      (p) => p.mediaKind === "video" && p.createdAt >= period,
    ).length,
  };
}
