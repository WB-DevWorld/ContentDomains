// Featured appearances are counted in one request per moment (M-111), not one per circle:
// the circles on screen all pass their one-second mark together, and each used to send its
// own POST. The server takes up to 20 ids at a time.
export const FEATURED_COUNT_BATCH = 20;

type Send = (csrfToken: string, kind: "seen" | "open", ids: string[]) => Promise<void>;

export function createCountBatcher(send: Send, delayMs = 250, schedule: (fn: () => void, ms: number) => unknown = setTimeout) {
  const waiting = new Map<string, { csrfToken: string; kind: "seen" | "open"; ids: Set<string> }>();
  let timer: unknown = null;
  const flush = () => {
    timer = null;
    const batches = [...waiting.values()];
    waiting.clear();
    for (const batch of batches) {
      const ids = [...batch.ids];
      for (let start = 0; start < ids.length; start += FEATURED_COUNT_BATCH) void send(batch.csrfToken, batch.kind, ids.slice(start, start + FEATURED_COUNT_BATCH));
    }
  };
  return {
    add(csrfToken: string, kind: "seen" | "open", id: string) {
      const key = kind + "|" + csrfToken;
      const batch = waiting.get(key) ?? { csrfToken, kind, ids: new Set<string>() };
      batch.ids.add(id);
      waiting.set(key, batch);
      if (timer === null) timer = schedule(flush, delayMs);
    },
    flush,
  };
}
