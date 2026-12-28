// What each plan unlocks beyond its numeric allowances, read from the same constants and
// settings that enforce it, so the plans page cannot promise more than the server allows (M-095).
import { COLLECTION_PLAN } from '../content/privacy.js';
import { OTHER_AREAS_ONLY, PRIVATE_PLANS, linksAllowed, minimumNarrationSeconds } from '../content/content.policy.js';
import { ATTACHMENT_PLANS, CONTROL_PLANS } from '../content/content.engagement.js';
import { storedFeaturedSettings } from '../content/featured.policy.js';
import { DEFAULT_BOOKING_SETTINGS, type BookingSettings } from '../bookings/booking-settings.js';
import { PERIODS, parseInsightTiers, type Part } from '../analytics/insights.js';

const ORDER = ['Free', 'Basic', 'Plus', 'Pro', 'Max', 'Ultra'] as const;
type Plan = (typeof ORDER)[number];
const first = (test: (plan: Plan) => boolean): Plan | null => ORDER.find(test) ?? null;

export type PlanFeature = { key: string; label: string; from: Plan | null };

/** Featured posts each plan may have in a month. */
export const featuredNumbers = (setting: unknown): Record<Plan, number> => storedFeaturedSettings(setting).monthly;

export function planFeatures(featuredSettings: unknown, insightSettings?: unknown, bookings: Pick<BookingSettings, 'capacityFromPlan' | 'hoursFromPlan' | 'whatsappFromPlan'> = DEFAULT_BOOKING_SETTINGS): PlanFeature[] {
  const featured = storedFeaturedSettings(featuredSettings);
  // Insights are paid (M-125): each row starts at the first plan whose tier has it.
  const tiers = parseInsightTiers(insightSettings);
  const insights = (part: Part) => first((plan) => tiers[plan].periods.length > 0 && tiers[plan].parts.includes(part));
  const longest = PERIODS[PERIODS.length - 1];
  const features: PlanFeature[] = [
    { key: 'privatePosts', label: 'Private collections and posts', from: COLLECTION_PLAN.private as Plan },
    { key: 'chosenPeople', label: 'Share with chosen people', from: COLLECTION_PLAN.person as Plan },
    { key: 'privateLink', label: 'Share by private link', from: COLLECTION_PLAN.link as Plan },
    { key: 'privateNarration', label: 'Keep your narration private', from: first((plan) => PRIVATE_PLANS.has(plan)) },
    { key: 'shortNarration', label: '30-second narrations', from: first((plan) => minimumNarrationSeconds(plan) < 60) },
    { key: 'attachOthers', label: 'Attach your services to others’ posts', from: first((plan) => ATTACHMENT_PLANS.has(plan)) },
    { key: 'attachSameArea', label: 'Attach your services to posts from your own area', from: first((plan) => ATTACHMENT_PLANS.has(plan) && !OTHER_AREAS_ONLY.has(plan)) },
    { key: 'controlAttachments', label: 'Choose who attaches services to your posts', from: first((plan) => CONTROL_PLANS.has(plan)) },
    { key: 'offeringVideo', label: 'Video on your products and services', from: first((plan) => PRIVATE_PLANS.has(plan)) },
    { key: 'profileLinks', label: 'Website links in your profile', from: first(linksAllowed) },
    { key: 'bookingHours', label: 'Bookings: opening hours, days off and holidays', from: bookings.hoursFromPlan },
    { key: 'bookingCapacity', label: 'Bookings: several clients at the same time', from: bookings.capacityFromPlan },
    { key: 'bookingWhatsapp', label: 'Bookings: clients can confirm on WhatsApp', from: bookings.whatsappFromPlan },
    { key: 'featured', label: 'Featured members', from: first((plan) => featured.monthly[plan] > 0) },
    { key: 'insights', label: 'Insights: views, visits, likes and saves', from: insights('totals') },
    { key: 'insightsTrends', label: 'Insights: day-by-day trends and change', from: insights('change') },
    { key: 'insightsAudience', label: 'Insights: viewers, enquiries, best posts', from: insights('viewers') },
    { key: 'insightsHistory', label: 'Insights: all 5 years and 3 months', from: first((plan) => tiers[plan].periods.includes(longest)) },
  ];
  return features;
}
