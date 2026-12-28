import { factsJson } from "./structured-data";

/** The page's facts for search engines (M-175). Nothing here is shown. */
export function PageFacts({ facts }: { facts: Record<string, unknown> | null }) {
  return facts && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: factsJson(facts) }} />;
}
