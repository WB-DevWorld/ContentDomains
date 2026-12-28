// Prices for several of one thing (M-183), apart from React so tests import it.
export type PriceStep = { from: number; to: number | null; price: number };

/** What one costs in a line of `quantity`. */
export const priceAt = (item: { price: number; steps?: PriceStep[] }, quantity: number): number =>
  item.steps?.find(step => quantity >= step.from && (step.to === null || quantity <= step.to))?.price ?? item.price;

/** M-184: the last step ends where the shop's wholesale price begins. */
export const shownSteps = (steps: PriceStep[], wholesaleFrom?: number): PriceStep[] =>
  wholesaleFrom ? steps.filter(step => step.from < wholesaleFrom).map(step => step.to === null || step.to >= wholesaleFrom ? { ...step, to: wholesaleFrom - 1 } : step) : steps;

/** "1", "2 to 5" or "6 or more". */
export const stepWords = ({ from, to }: PriceStep): string => to === null ? `${from} or more` : to === from ? String(from) : `${from} to ${to}`;
