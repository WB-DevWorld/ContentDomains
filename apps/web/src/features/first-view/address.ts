/** On a request that this server makes to itself for the page (M-229), so that it is not sent round again. */
export const FIRST_VIEW_HEADER = "x-matlao-first-view";

/** The visitor's address, from the parts behind /first-view/. Only the pages in next.config.ts come here. */
export function innerPath(parts: readonly string[] = []): string {
  return parts.length ? "/" + parts.map(encodeURIComponent).join("/") + "/" : "/";
}

/** MATLAO_FIRST_VIEW=off sends pages as Next.js makes them, without a new version. */
export const firstViewOn = (env: Record<string, string | undefined> = process.env) => env.MATLAO_FIRST_VIEW?.trim().toLowerCase() !== "off";
