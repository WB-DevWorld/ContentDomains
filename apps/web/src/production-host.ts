// The same web image runs on staging and production, so anything kept off the public site
// is decided per request from the host, never at build time.
const productionHosts = new Set(["matlao.com", "www.matlao.com"]);

/** Host header value without port or trailing dot, lower-cased. */
function bareHost(value: string | null | undefined): string {
  const first = (value ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  return first.replace(/:\d+$/, "").replace(/\.$/, "");
}

export function isProductionHost(...hosts: (string | null | undefined)[]): boolean {
  return hosts.some(host => productionHosts.has(bareHost(host)));
}

/** v10's responsive preview harness (/views/) is a staging tool and is not served on matlao.com. */
export function isStagingOnlyPath(pathname: string): boolean {
  return pathname === "/views" || pathname.startsWith("/views/");
}

export function blockedOnProduction(pathname: string, ...hosts: (string | null | undefined)[]): boolean {
  return isStagingOnlyPath(pathname) && isProductionHost(...hosts);
}
