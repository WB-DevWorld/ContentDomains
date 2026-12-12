// Featured members settings (M-050). Admins edit these numbers; defaults come from the
// 8 December commercial design that the owner approved on 12 December 2026.
export const PLANS = ['Free', 'Basic', 'Plus', 'Pro', 'Max', 'Ultra'] as const;
export type PlanName = (typeof PLANS)[number];
export type PerPlan = Record<PlanName, number>;
export interface FeaturedSettings {
  monthly: PerPlan;
  daily: PerPlan;
  postsBehind: PerPlan;
  windowHours: number;
  claimHours: number;
  railSize: number;
  appearancesPerViewerPerDay: number;
}
export const DEFAULT_FEATURED: FeaturedSettings = {
  monthly: { Free: 0, Basic: 0, Plus: 0, Pro: 0, Max: 20, Ultra: 60 },
  daily: { Free: 0, Basic: 0, Plus: 0, Pro: 0, Max: 1, Ultra: 2 },
  postsBehind: { Free: 1, Basic: 1, Plus: 1, Pro: 1, Max: 1, Ultra: 2 },
  windowHours: 24,
  claimHours: 24,
  railSize: 10,
  appearancesPerViewerPerDay: 2,
};
/** Most members staff may feature at once, on top of members' own activations. */
export const STAFF_FEATURE_LIMIT = 10;

export class FeaturedSettingsError extends Error {}

function whole(value: unknown, label: string, min: number, max: number): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isInteger(n) || n < min || n > max) throw new FeaturedSettingsError(`${label} must be a whole number from ${min} to ${max}.`);
  return n;
}
function perPlan(value: unknown, label: string, min: number, max: number): PerPlan {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new FeaturedSettingsError(`${label} needs a number for every plan.`);
  const source = value as Record<string, unknown>;
  const extra = Object.keys(source).filter(key => !(PLANS as readonly string[]).includes(key));
  if (extra.length) throw new FeaturedSettingsError(`${label} has an unknown plan: ${extra[0]}.`);
  return Object.fromEntries(PLANS.map(plan => [plan, whole(source[plan], `${label} for ${plan}`, min, max)])) as PerPlan;
}

/** Validates a complete settings object. Daily limits may not exceed monthly ones. */
export function parseFeaturedSettings(value: unknown): FeaturedSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new FeaturedSettingsError('Settings are required.');
  const v = value as Record<string, unknown>;
  const settings: FeaturedSettings = {
    monthly: perPlan(v.monthly, 'Activations a month', 0, 1000),
    daily: perPlan(v.daily, 'Activations a day', 0, 50),
    postsBehind: perPlan(v.postsBehind, 'Posts behind the circle', 1, 2),
    windowHours: whole(v.windowHours, 'Featured window (hours)', 1, 720),
    claimHours: whole(v.claimHours, 'Time to claim after publishing (hours)', 1, 168),
    railSize: whole(v.railSize, 'Members in the rail', 1, 20),
    appearancesPerViewerPerDay: whole(v.appearancesPerViewerPerDay, 'Counted appearances per viewer a day', 1, 20),
  };
  for (const plan of PLANS) {
    if (settings.daily[plan] > settings.monthly[plan]) throw new FeaturedSettingsError(`Activations a day for ${plan} cannot be more than a month.`);
  }
  return settings;
}

/** Stored settings merged over defaults, so a missing or older row still works. */
export function storedFeaturedSettings(value: unknown): FeaturedSettings {
  try { return parseFeaturedSettings({ ...DEFAULT_FEATURED, ...(value && typeof value === 'object' ? value : {}) }); }
  catch { return DEFAULT_FEATURED; }
}

export function planName(value: string): PlanName {
  return (PLANS as readonly string[]).includes(value) ? value as PlanName : 'Free';
}

/**
 * Start of the member's current Featured month. With a paid subscription it is the
 * latest monthly anniversary of its anchor (the same day rule as billing, M-052);
 * without one it is the start of the UTC calendar month.
 */
export function featuredMonthStart(now: number, anchor: number | null, anniversaryDay: number | null): number {
  const today = new Date(now);
  if (anchor === null || anniversaryDay === null || anchor > now) return Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1);
  const on = (year: number, month: number) => {
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const time = new Date(anchor);
    return Date.UTC(year, month, Math.min(anniversaryDay, lastDay), time.getUTCHours(), time.getUTCMinutes(), time.getUTCSeconds(), time.getUTCMilliseconds());
  };
  const thisMonth = on(today.getUTCFullYear(), today.getUTCMonth());
  return thisMonth <= now ? thisMonth : on(today.getUTCFullYear(), today.getUTCMonth() - 1);
}
