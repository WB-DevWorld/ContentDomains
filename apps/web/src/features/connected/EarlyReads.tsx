import { earlyReadsScript } from "./early-reads";

export const SESSION_PATH = "/api/auth/me";
/** Asks for the page's first answers while its scripts are still on their way (early-reads.ts). Stands before the content. */
export function EarlyReads({ paths, plainAddress = false }: { paths: readonly string[]; plainAddress?: boolean }) {
  return <script dangerouslySetInnerHTML={{ __html: earlyReadsScript([SESSION_PATH, ...paths], { plainAddress }) }} />;
}
