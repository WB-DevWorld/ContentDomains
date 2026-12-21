// Site analytics with Umami (M-125, phase 1). Umami runs beside the app; its tracker and its
// /api/send are reached on Matlao's own address under /stats/ (a rewrite in next.config.ts),
// so no outside host is added to the security policy and no cookie is set. The Umami website
// id differs per server, so it is read when the page loads (UMAMI_WEBSITE_ID), not at build.
// Search strings and #hashes are never sent, and Do Not Track is respected.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A valid Umami website id, or null (site analytics off). */
export function websiteId(value: string | undefined): string | null {
  const id = value?.trim().toLowerCase();
  return id && UUID.test(id) ? id : null;
}

/** The small script that adds Umami's tracker, or an empty script when analytics is off. */
export function loaderScript(id: string | null): string {
  if (!id) return "";
  return `(()=>{if(document.querySelector("script[data-website-id]"))return;const s=document.createElement("script");s.defer=true;s.src="/stats/script.js";` +
    `s.dataset.websiteId=${JSON.stringify(id)};s.dataset.hostUrl=location.origin+"/stats";s.dataset.excludeSearch="true";s.dataset.excludeHash="true";s.dataset.doNotTrack="true";` +
    `document.head.appendChild(s);})();`;
}
