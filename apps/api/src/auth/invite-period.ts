/** How often a member's invite allowance renews (day, week, month or year) (owner, 13 December 2026, M-106). UTC, which is Accra's time; weeks start on Monday. */
export type InvitePeriod = 'day' | 'week' | 'month' | 'year';
export const INVITE_PERIODS: readonly InvitePeriod[] = ['day', 'week', 'month', 'year'];
export function isInvitePeriod(value: unknown): value is InvitePeriod {
  return typeof value === 'string' && (INVITE_PERIODS as readonly string[]).includes(value);
}
