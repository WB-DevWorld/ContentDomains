// Public object IDs identify the action. Message text and account identity stay out of the URL.
type ComposeIntent =
  | { kind: "comment"; post: string; parent: string | null }
  | { kind: "enquiry"; provider: string; offer: string };

const params = [
  "compose",
  "replyTo",
  "composePost",
  "provider",
  "offering",
] as const;

export function lookPath(slug: string, owner: string) {
  if (slug.startsWith("device:" + owner + ":")) {
    const id = slug.slice(("device:" + owner + ":").length);
    return (
      "/post/?owner=" +
      encodeURIComponent(owner) +
      "&id=" +
      encodeURIComponent(id)
    );
  }
  if (slug.startsWith("editorial:")) {
    return (
      "/community/?account=" +
      encodeURIComponent(owner) +
      "&work=" +
      encodeURIComponent(slug.slice("editorial:".length))
    );
  }
  return "/look/" + encodeURIComponent(slug) + "/";
}

export function composePath(base: string, intent: ComposeIntent) {
  const url = new URL(base, "https://matlao.invalid");
  for (const key of params) url.searchParams.delete(key);
  url.searchParams.set("compose", intent.kind);
  if (intent.kind === "comment") {
    url.searchParams.set("composePost", intent.post);
    if (intent.parent) url.searchParams.set("replyTo", intent.parent);
    url.hash = url.pathname === "/post/" ? "discussion" : "comments";
  } else {
    url.searchParams.set("provider", intent.provider);
    url.searchParams.set("offering", intent.offer);
    url.hash = url.pathname === "/listings/" ? "" : "services";
  }
  return url.pathname + url.search + url.hash;
}

export function readComposeIntent(search: string): ComposeIntent | null {
  const query = new URLSearchParams(search);
  if (query.get("compose") === "comment" && query.get("composePost"))
    return {
      kind: "comment",
      post: query.get("composePost")!,
      parent: query.get("replyTo"),
    };
  if (
    query.get("compose") === "enquiry" &&
    query.get("provider") &&
    query.get("offering")
  )
    return {
      kind: "enquiry",
      provider: query.get("provider")!,
      offer: query.get("offering")!,
    };
  return null;
}

export function finishContinuation() {
  const url = new URL(location.href);
  for (const key of params) url.searchParams.delete(key);
  history.replaceState(history.state, "", url.pathname + url.search + url.hash);
}

export function revealComposer(element: HTMLElement | null) {
  if (!element) return;
  let ancestor = element.parentElement;
  while (ancestor) {
    if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
    ancestor = ancestor.parentElement;
  }
  requestAnimationFrame(() => {
    if (!element.isConnected) return;
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: "center" });
  });
}
