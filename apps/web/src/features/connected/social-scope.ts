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

export type SocialAttempt = {
  scope: string;
  resourceKey: string;
  generation: number;
  controller: AbortController;
};

/**
 * One social control's in-flight attempt.
 * A write stays exclusive. A reconciliation read can be replaced by a newer
 * action, another post, or another person, account or session.
 */
export class SocialAttempts {
  private generation = 0;
  private pending: SocialAttempt | null = null;
  private active: SocialAttempt | null = null;
  private reading = false;
  private ready = false;
  private resourceKey = "";
  private scope = "";
  private session: Session | null = null;

  observe(resourceKey: string, session: Session | null) {
    const scope = viewerScope(session);
    const changed = this.ready && (resourceKey !== this.resourceKey || scope !== this.scope);
    this.resourceKey = resourceKey;
    this.scope = scope;
    this.session = session;
    this.ready = true;
    if (changed) this.invalidate();
  }

  begin(): SocialAttempt | null {
    if (!this.session || !isCurrentSocialScope(this.scope, this.session)) return null;
    if (this.pending && !this.reading) return null;
    this.active?.controller.abort();
    this.pending?.controller.abort();
    this.reading = false;
    this.generation += 1;
    const attempt: SocialAttempt = {
      scope: this.scope,
      resourceKey: this.resourceKey,
      generation: this.generation,
      controller: new AbortController(),
    };
    this.pending = attempt;
    this.active = attempt;
    return attempt;
  }

  /** The canonical read may be overtaken; the original write is not repeated. */
  openForNewerAction(attempt: SocialAttempt) {
    if (this.pending === attempt) this.pending = null;
    this.reading = true;
  }

  current(attempt: SocialAttempt): boolean {
    return !attempt.controller.signal.aborted
      && attempt.generation === this.generation
      && attempt.resourceKey === this.resourceKey
      && isCurrentSocialScope(attempt.scope, this.session);
  }

  finish(attempt: SocialAttempt): boolean {
    const accepted = this.current(attempt);
    if (this.pending === attempt) this.pending = null;
    if (this.active === attempt) this.active = null;
    if (accepted) this.reading = false;
    return accepted;
  }

  dispose() {
    this.invalidate();
  }

  private invalidate() {
    this.generation += 1;
    this.reading = false;
    this.active?.controller.abort();
    this.pending?.controller.abort();
    this.pending = null;
    this.active = null;
  }
}

export function socialEventDetail(event: Event, session: Session | null): SocialEventDetail | null {
  const detail: unknown = (event as CustomEvent<unknown>).detail;
  if (!detail || typeof detail !== "object") return null;
  const value = detail as SocialEventDetail;
  return typeof value.scope === "string" && isCurrentSocialScope(value.scope, session) ? value : null;
}
