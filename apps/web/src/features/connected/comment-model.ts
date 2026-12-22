import type { Mention } from "./mentions";

export type Comment = {
  id: string;
  parentId: string | null;
  depth: number;
  status: string;
  message: string | null;
  mentions?: Mention[];
  author: { id: string; displayName: string };
  replyTo: { id: string; displayName: string } | null;
  createdAt: string;
};

/** Keep replies beneath their own thread while accepting paginated parent gaps. */
export function orderComments(input: Comment[]) {
  const unique = new Map(input.map(comment => [comment.id, comment]));
  const children = new Map<string, Comment[]>();
  const roots: Comment[] = [];
  for (const comment of unique.values()) {
    if (!comment.parentId || !unique.has(comment.parentId) || comment.parentId === comment.id) roots.push(comment);
    else children.set(comment.parentId, [...(children.get(comment.parentId) ?? []), comment]);
  }
  const result: Comment[] = [];
  const visited = new Set<string>();
  function visit(comment: Comment) {
    if (visited.has(comment.id)) return;
    visited.add(comment.id); result.push({ ...comment, depth: Math.max(1, Math.min(3, comment.depth)) });
    for (const child of children.get(comment.id) ?? []) visit(child);
  }
  roots.forEach(visit);
  for (const comment of unique.values()) visit(comment);
  return result;
}

export const reportReasons = [
  ["spam", "Spam"], ["scam", "Scam or fraud"], ["harassment", "Harassment or bullying"],
  ["hate", "Hate or discrimination"], ["sexual_content", "Sexual content"], ["child_safety", "Child safety"],
  ["violence", "Violence or threats"], ["impersonation", "Impersonation"], ["privacy", "Privacy or personal information"],
  ["copyright", "Copyright or permission"], ["misleading_content", "Misleading content or authorship"], ["other", "Other"],
] as const;
