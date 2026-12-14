// The exact addresses each part of a page asks for, in one place so a combined page answer
// can hand each part its data (M-111). A mismatch would only cost an extra request.
const enc = encodeURIComponent;

export const postPagePath = (postId: string, key?: string | null) => "/api/posts/" + enc(postId) + "/page" + (key ? "?key=" + enc(key) : "");
export const postCommentsPath = (postId: string, key?: string | null) => "/api/posts/" + enc(postId) + "/comments?limit=50" + (key ? "&key=" + enc(key) : "");
export const postAttachmentsPath = (postId: string, key?: string | null) => "/api/posts/" + enc(postId) + "/attachments" + (key ? "?key=" + enc(key) : "");
export const postRelatedPath = (postId: string) => "/api/posts/" + enc(postId) + "/related";

type PostPage = { post: { id: string }; comments?: unknown; attachments?: unknown; related?: unknown };

/** The parts of a combined post-page answer, as [their own address, their data]. Missing parts are left out. */
export function postPageParts(page: PostPage, key?: string | null): [string, unknown][] {
  const id = page.post.id;
  const parts: [string, unknown][] = [];
  if (page.comments) parts.push([postCommentsPath(id, key), page.comments]);
  if (page.attachments) parts.push([postAttachmentsPath(id, key), page.attachments]);
  if (page.related) parts.push([postRelatedPath(id), page.related]);
  return parts;
}

export const rankingPath = (id: string) => "/api/rankings/" + enc(id);
export const rankingListsPath = (country: string, open: string) => "/api/rankings?country=" + enc(country) + "&open=" + enc(open || "first");
