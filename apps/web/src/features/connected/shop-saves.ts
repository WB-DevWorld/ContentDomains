// Saved products (M-145's API, M-144's pages), apart from React so tests import it.
export type SaveNotices = { notifyStock: boolean; notifyPrice: boolean };
export type Save = SaveNotices & { productId: string; savedAt: string };
/** GET, PUT and DELETE /api/shop/saves all answer with the whole list. */
export type SavesAnswer<P> = { ids: string[]; products: P[]; saves: Save[]; reachable: boolean; /** Saved, but its shop is not answering just now (M-146). */ unreachableIds?: string[]; max: number };

export const savePath = (id: string) => "/api/shop/saves/" + encodeURIComponent(id);
export const noticesOf = (answer: Pick<SavesAnswer<unknown>, "saves"> | null, id: string): SaveNotices => {
  const save = answer?.saves.find(item => item.productId === id);
  return { notifyStock: save?.notifyStock ?? false, notifyPrice: save?.notifyPrice ?? false };
};
/** The list with one product's notices changed, shown while the server is still answering. */
export function withNotices<P>(answer: SavesAnswer<P>, id: string, change: Partial<SaveNotices>): SavesAnswer<P> {
  return { ...answer, saves: answer.saves.map(save => save.productId === id ? { ...save, ...change } : save) };
}

const SAVED = "Saved: ";
export const savedMessage = (title: string) => SAVED + title;
export const removedMessage = (title: string) => "Removed from saved: " + title;
export const waitingMessage = (title: string) => SAVED + title + ". We’ll tell you in Matlao when it’s back.";
/** Whether a shop message is about something just saved, so it can lead to the saved list. */
export const isSavedMessage = (message: string) => message.startsWith(SAVED);
