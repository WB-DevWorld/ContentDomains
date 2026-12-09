import type { DevicePost } from "../local-posts/post-store.ts";
import {
  emptyWriting,
  wordCount,
  type Writing,
} from "../local-posts/writing-model.ts";

export const enrichmentPrefix = "post-enrichment:";
export const enrichmentKey = (id: string) => enrichmentPrefix + id;
export type EnrichmentState =
  | "Queued"
  | "Needs review"
  | "Published"
  | "Creator editing";
export type EnrichmentJob = {
  postId: string;
  owner: string;
  allowed: boolean;
  status: EnrichmentState;
  message: string;
  terms: string[];
  noticeRevision: number;
  deliveredRevision: number;
};
export function newEnrichmentJob(
  post: Pick<DevicePost, "id" | "ownerId">,
  allowed: boolean,
): EnrichmentJob {
  return {
    postId: post.id,
    owner: post.ownerId ?? "personal",
    allowed,
    status: "Queued",
    message: "Waiting for the local writing pass.",
    terms: [],
    noticeRevision: 0,
    deliveredRevision: 0,
  };
}
export function phrases(
  post: Pick<DevicePost, "title" | "locality" | "category" | "collection">,
) {
  const source = [
    post.title,
    post.category,
    post.collection,
    post.locality && post.category
      ? post.category + " in " + post.locality
      : "",
    post.locality && post.title ? post.title + " in " + post.locality : "",
  ];
  const seen = new Set<string>();
  return source.flatMap((value) => {
    const text = value?.trim().replace(/\s+/g, " ");
    if (!text || seen.has(text.toLowerCase())) return [];
    seen.add(text.toLowerCase());
    return [text.slice(0, 160)];
  });
}
export function sufficientlyDetailed(text: string) {
  if (wordCount(text) < 300 || text.length > 16000) return false;
  const tokens = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const sentences = text
    .split(/[.!?。！？]+(?:\s|$)|\n+/u)
    .filter((part) => wordCount(part) >= 4);
  if (sentences.length < 3) return false;
  const triples = new Set(
    tokens.slice(2).map((_, i) => tokens.slice(i, i + 3).join(" ")),
  );
  return (
    new Set(tokens).size >= 35 && triples.size / (tokens.length - 2) >= 0.55
  );
}
export function evaluateEnrichment(
  post: DevicePost,
  writing: Writing | undefined,
  job: EnrichmentJob,
  now: number,
) {
  const current = writing ?? emptyWriting(),
    terms = phrases(post);
  let status: EnrichmentState = "Needs review",
    message = "";
  let edition: Writing | undefined;
  if (post.publishedArticle || current.revision > 0 || current.history.length) {
    status = "Creator editing";
    message =
      "Existing writing was preserved. Continue in your article editor.";
  } else if (post.privateNarration || !job.allowed || !post.deviceVisible) {
    message =
      "Prepare and review an article in your editor. Automatic transcript publication needs an explicitly approved public source.";
  } else if (!sufficientlyDetailed(post.publicTranscript ?? "")) {
    message =
      "The public transcript needs more distinct, supported detail before a 300-word edition can be published.";
  } else {
    const text = post.publicTranscript!.trim();
    if (current.draft && current.draft.trim() !== text) {
      status = "Creator editing";
      message = "A separate draft exists. Review it in your article editor.";
    } else {
      status = "Published";
      message = "A transcript edition is now available on your post.";
      edition = {
        state: "Published",
        revision: current.revision + 1,
        draft: text,
        history: [{ text, at: now, origin: "transcript" }],
      };
    }
  }
  const changed = job.status !== status || job.message !== message;
  return {
    edition,
    job: {
      ...job,
      status,
      message,
      terms,
      noticeRevision: job.noticeRevision + (changed ? 1 : 0),
    },
  };
}
