// What each plan unlocks beyond its numeric allowances, read from the same constants and
// settings that enforce it, so the plans page cannot promise more than the server allows (M-095).
import { COLLECTION_PLAN } from '../content/privacy.js';
import { PRIVATE_PLANS, minimumNarrationSeconds } from '../content/content.policy.js';
import { ATTACHMENT_PLANS, CONTROL_PLANS } from '../content/content.engagement.js';
import { storedFeaturedSettings } from '../content/featured.policy.js';

const ORDER = ['Free', 'Basic', 'Plus', 'Pro', 'Max', 'Ultra'] as const;
type Plan = (typeof ORDER)[number];
const first = (test: (plan: Plan) => boolean): Plan | null => ORDER.find(test) ?? null;

export type PlanFeature = { key: string; label: string; from: Plan | null };

export function planFeatures(featuredSettings: unknown): PlanFeature[] {
  const featured = storedFeaturedSettings(featuredSettings);
  const features: PlanFeature[] = [
    { key: 'privatePosts', label: 'Private collections and posts', from: COLLECTION_PLAN.private as Plan },
    { key: 'chosenPeople', label: 'Share with chosen people', from: COLLECTION_PLAN.person as Plan },
    { key: 'privateLink', label: 'Share by private link', from: COLLECTION_PLAN.link as Plan },
    { key: 'privateNarration', label: 'Keep your narration private', from: first((plan) => PRIVATE_PLANS.has(plan)) },
    { key: 'shortNarration', label: '30-second narrations', from: first((plan) => minimumNarrationSeconds(plan) < 60) },
    { key: 'attachOthers', label: 'Attach your services to others’ posts', from: first((plan) => ATTACHMENT_PLANS.has(plan)) },
    { key: 'controlAttachments', label: 'Choose who attaches services to your posts', from: first((plan) => CONTROL_PLANS.has(plan)) },
    { key: 'featured', label: 'Featured members', from: first((plan) => featured.monthly[plan] > 0) },
  ];
  return features;
}
