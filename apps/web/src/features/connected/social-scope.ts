import type { Session } from "./contracts";
import { sessionExpiry, sessionRequestEpoch } from "./session-recovery.ts";

/** Viewer projections include private relationship state, even on public posts. */
export function viewerScope(session: Session | null): string {
  return JSON.stringify([session?.user.id ?? null, session?.account.id ?? null, sessionRequestEpoch()]);
}

/** Events and responses are hints for the exact authority that initiated them. */
export function isCurrentSocialScope(scope: string, session: Session | null): boolean {
  const expiry = sessionExpiry(session);
  return Boolean(session && scope === viewerScope(session) && (expiry === null || expiry > Date.now()));
}

export type SocialEventDetail = {
  scope: string;
  postId?: string;
  accountId?: string;
  liked?: boolean;
  likeCount?: number;
  saved?: boolean;
  following?: boolean;
  followerCount?: number;
};

export function socialEventDetail(event: Event, session: Session | null): SocialEventDetail | null {
  const detail: unknown = (event as CustomEvent<unknown>).detail;
  if (!detail || typeof detail !== "object") return null;
  const value = detail as SocialEventDetail;
  return typeof value.scope === "string" && isCurrentSocialScope(value.scope, session) ? value : null;
}
