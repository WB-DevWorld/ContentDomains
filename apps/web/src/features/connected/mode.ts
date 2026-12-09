/** Connected is the release default. The local prototype requires explicit opt-in. */
export const isPreview = process.env.NEXT_PUBLIC_MATLAO_MODE === "preview";

export function safeReturnTo(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\r\n]/.test(value)) return "/";
  try {
    const url = new URL(value, "https://matlao.invalid");
    if (url.origin !== "https://matlao.invalid" || /^\/(?:api\/auth|account)(?:\/|$)/.test(url.pathname)) return "/";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}

export function signInPath(returnTo = "/") {
  return "/api/auth/login?returnTo=" + encodeURIComponent(safeReturnTo(returnTo));
}

export function postPath(id: string) {
  return "/post/?id=" + encodeURIComponent(id);
}

export function isUsableUpload(status: string) {
  return ["uploaded", "processing", "ready"].includes(status);
}

export function publicationMessage(status: string) {
  if (status === "published") return "Your post is live.";
  if (status === "needs_review") return "Your post is waiting for review.";
  if (status === "failed") return "Your post needs attention before it can be published.";
  if (status === "removed") return "This post has been removed.";
  return "Your post was received. Its media and narration are being checked before publication.";
}

/** A server response must not turn a media source into an executable URL. */
export function safeMediaUrl(value: string | undefined): string | undefined {
  if (!value) return;
  if (value.startsWith("/") && !value.startsWith("//") && !/[\\\r\n]/.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch { /* An unavailable asset has no source. */ }
}
