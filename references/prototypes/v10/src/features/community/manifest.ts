import { briefsFor, editorialAccounts } from "./seed.ts";
import type { SeedWork } from "./review.ts";

export function seedManifest(works: SeedWork[]) {
  const reviewed = new Map(works.map((w) => [w.briefId, w]));
  return {
    kind: "Matlao device-only editorial preflight",
    productionIdentitiesProvisioned: 0,
    productionWorksPublished: 0,
    grantType: "administrative preview",
    accounts: editorialAccounts.map((account) => ({
      ...account,
      managedBy: "Matlao",
      accessLobbyIdentity: null,
      works: briefsFor(account).map((brief) => {
        const w = reviewed.get(brief.id);
        return {
          ...brief,
          status: w ? "reviewed-on-device" : "open-brief",
          seedMediaType: "AI-generated image",
          ...(w && {
            title: w.title,
            alt: w.alt,
            imageSha256: w.digest,
            imageRights: w.rights,
            narrationSeconds: w.seconds,
            transcript: w.transcript,
            article: w.article,
            reviewer: w.reviewer,
            reviewedAt: new Date(w.reviewedAt).toISOString(),
          }),
        };
      }),
    })),
  };
}
