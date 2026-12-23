/**
 * Which plan the membership page opens on (M-154). Someone whose renewal is due sees the plan they
 * need to renew. Everyone else sees the next plan up, or their own when nothing is above it. It never
 * opens on a smaller plan: a downgrade is offered only after the member picks one.
 */
export function openingPlan<T extends string>(order: readonly T[], choices: readonly T[], current: T, due: T | null): T | undefined {
  if (due && choices.includes(due)) return due;
  const above = choices.filter(plan => order.indexOf(plan) > order.indexOf(current)).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return above[0] ?? choices.find(plan => plan === current) ?? choices[0];
}
