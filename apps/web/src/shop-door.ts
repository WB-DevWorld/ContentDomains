/** Asks the API whether this visitor has a Shop (M-218), with only what says where they connect from. */
const TIMEOUT_MS = 2500;

export async function shopClosedFor(headers: { get(name: string): string | null }, options: { apiOrigin?: string; fetcher?: typeof fetch } = {}): Promise<boolean> {
  const country = headers.get("cf-ipcountry");
  try {
    const origin = new URL(options.apiOrigin ?? "http://matlao-api:3001").origin;
    const response = await (options.fetcher ?? fetch)(origin + "/api/availability", {
      cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { accept: "application/json", ...(country ? { "cf-ipcountry": country } : {}) },
    });
    return response.ok && ((await response.json()) as { shop?: unknown }).shop === false;
  } catch {
    // The API is away for a moment, as in a release. The page opens empty: every read of its own is refused by the API too.
    return false;
  }
}
