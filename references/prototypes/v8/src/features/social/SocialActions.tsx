"use client";

import Link from "next/link";
import { profilePath } from "../profile/portfolio";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import type { Look } from "@/data/catalog";
import Services from "../look/Services";
import { getAttachedServices } from "@/data/services";
import { useSaved } from "@/features/saved/save-store";
import { useFollow, usePostSocial } from "./social-store";
import {
  maxCommentLength,
  commentPage,
  commentPathIds,
  topLevelPageSize,
  replyPageSize,
  type ThreadGroup,
  sampleLikes,
  type ThreadComment,
} from "./thread-model";
import "./social.css";

import { requireActor } from "../account/actor";
import {
  composePath,
  finishContinuation,
  lookPath,
  readComposeIntent,
  revealComposer,
} from "../account/continuation";
import { useActor } from "../account/useActor";
import { ReportButton } from "../activity/ReportButton";

export { useFollow };

type GlyphName =
  | "heart"
  | "comments"
  | "share"
  | "bookmark"
  | "check"
  | "plus"
  | "close"
  | "send";
const glyphs: Record<GlyphName, string> = {
  heart:
    "M20.8 4.9a5.45 5.45 0 0 0-7.7 0L12 6l-1.1-1.1a5.45 5.45 0 0 0-7.7 7.7L12 21l8.8-8.4a5.45 5.45 0 0 0 0-7.7Z",
  comments:
    "M21 11.5c0 4.7-4 8.5-9 8.5-1.3 0-2.7-.2-3.8-.7L3 21l1.6-4.6A8.2 8.2 0 0 1 3 11.5 8.8 8.8 0 0 1 12 3a8.8 8.8 0 0 1 9 8.5Z",
  share: "m21 3-7 18-3.3-7.7L3 10l18-7Zm0 0L10.7 13.3",
  bookmark: "M6 4.5c0-.8.7-1.5 1.5-1.5h9c.8 0 1.5.7 1.5 1.5V21l-6-4-6 4V4.5Z",
  check: "m5 12 4 4L19 6",
  plus: "M12 5v14M5 12h14",
  close: "m6 6 12 12M18 6 6 18",
  send: "m4 12 8-8 8 8m-8-8v16",
};
function Glyph({
  name,
  filled = false,
  size = 21,
}: {
  name: GlyphName;
  filled?: boolean;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      aria-hidden="true"
    >
      <path d={glyphs[name]} />
    </svg>
  );
}

export function FollowButton({
  makerSlug,
  maker,
  className = "",
}: {
  makerSlug: string;
  maker: string;
  className?: string;
}) {
  const { ids, toggle, temporary } = useFollow();
  const followed = ids.includes(makerSlug);
  const actor = useActor();
  const [issue, setIssue] = useState("");
  if (actor.id === makerSlug)
    return (
      <Link className="ma-follow" href="/me/">
        Your profile
      </Link>
    );
  return (
    <span className={"ma-follow-wrap " + className}>
      <button
        type="button"
        className="ma-follow"
        aria-pressed={followed}
        aria-label={(followed ? "Unfollow " : "Follow ") + maker}
        onClick={() => setIssue(toggle(makerSlug))}
        title={
          temporary
            ? "Browser storage unavailable. Follows last for this visit."
            : "Manage who appears in your Following feed on this device"
        }
      >
        <Glyph name={followed ? "check" : "plus"} size={14} />
        {followed ? "Following" : "Follow"}
      </button>
      {issue && (
        <span role="status" className="ma-follow-issue">
          {issue}
        </span>
      )}
      {temporary && (
        <span className="ma-ephemeral" role="status">
          This visit only
        </span>
      )}
    </span>
  );
}

function Panel({
  children,
  title,
  onClose,
}: {
  children: ReactNode;
  title: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const el = ref.current;
    const trigger = document.activeElement;
    el?.showModal();
    return () => {
      if (el?.open) el.close();
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      className="ma-social-panel"
      ref={ref}
      aria-labelledby={titleId}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="ma-panel-inner">
        <div className="ma-panel-title">
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="ma-panel-close"
          >
            <Glyph name="close" size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

function Initial({ author }: { author: string }) {
  return (
    <span className="ma-note-initial" aria-hidden="true">
      {author
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0])
        .join("")}
    </span>
  );
}

export function Discussion({ look }: { look: Look }) {
  const state = usePostSocial(look.slug);
  const actor = useActor();
  const [text, setText] = useState("");
  const [parentId, setParentId] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const [pages, setPages] = useState<{
    post: string;
    limits: Map<string | null, number>;
    lastAdded: string | null;
  }>({ post: look.slug, limits: new Map(), lastAdded: null });
  const samePost = pages.post === look.slug;
  const revealed = commentPathIds(
    parentId ?? (samePost ? pages.lastAdded : null),
    state.byId,
  );
  const postPath = lookPath(look.slug, look.makerSlug);
  const commentPath = (parent: string | null) =>
    composePath(postPath, { kind: "comment", post: look.slug, parent });
  useEffect(() => {
    if (actor.id === "guest" || !state.ready) return;
    const intent = readComposeIntent(location.search);
    if (intent?.kind !== "comment" || intent.post !== look.slug) return;
    finishContinuation();
    if (
      intent.parent &&
      !state.comments.some((item) => item.id === intent.parent && !item.deleted)
    ) {
      setError(true);
      setStatus(
        "The comment you chose is unavailable. You can start a new comment.",
      );
    } else {
      setParentId(intent.parent);
    }
    revealComposer(input.current);
  }, [actor.id, look.slug, state.ready, state.comments]);
  const replyTo = state.comments.find((item) => item.id === parentId);
  function send(event: FormEvent) {
    event.preventDefault();
    if (!requireActor(commentPath(parentId))) return;
    setError(false);
    const added = state.add(text, parentId);
    if (!added) {
      setError(true);
      setStatus(
        "This reply could not be added. Check the text or start a new comment.",
      );
      return;
    }
    setPages((old) => ({
      post: look.slug,
      limits: old.post === look.slug ? old.limits : new Map(),
      lastAdded: added,
    }));
    setText("");
    setParentId(null);
    setStatus("Added to your device thread.");
  }
  function note(item: ThreadComment) {
    const addressed = item.addressedTo
      ? state.byId.get(item.addressedTo)
      : undefined;
    const reply = item.parentId !== null;
    return (
      <div className={"ma-note" + (reply ? " ma-note-reply" : "")}>
        <Initial author={item.deleted ? "—" : item.author} />
        <div className="ma-note-body">
          {item.deleted ? (
            <p className="ma-note-removed">Comment removed</p>
          ) : (
            <>
              <div className="ma-note-head">
                <strong>{item.author}</strong>
                {item.author === look.maker && !item.local && (
                  <span>Creator</span>
                )}
                {item.local && <span>On this device</span>}
              </div>
              <p>
                {addressed && !addressed.deleted && (
                  <strong>@{addressed.author} </strong>
                )}
                {item.body}
              </p>
              <div className="ma-note-actions">
                {
                  <button
                    type="button"
                    onClick={() => {
                      if (!requireActor(commentPath(item.id))) return;
                      setParentId(item.id);
                      setStatus("");
                      input.current?.focus();
                    }}
                  >
                    Reply<span className="ma-social-sr"> to {item.author}</span>
                  </button>
                }
                <ReportButton
                  kind="comment"
                  targetId={look.slug + "/" + item.id}
                  label={item.author + "’s comment"}
                  ownerId={
                    item.ownerId ?? (item.local ? "personal" : undefined)
                  }
                />
                {item.local && (item.ownerId ?? "personal") === actor.id && (
                  <button
                    type="button"
                    onClick={() => {
                      state.remove(item.id);
                      if (parentId === item.id) setParentId(null);
                      setStatus("Your comment was removed.");
                      setError(false);
                    }}
                  >
                    Remove<span className="ma-social-sr"> your comment</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }
  function renderPage(groups: ThreadGroup[], parent: string | null): ReactNode {
    if (!groups.length) return null;
    const size = parent ? replyPageSize : topLevelPageSize;
    const limit = (samePost ? pages.limits.get(parent) : undefined) ?? size;
    const { visible, remaining } = commentPage(groups, limit, revealed);
    const more = parent ? "Show more replies" : "Show more comments";
    return (
      <ul className={parent ? "ma-replies" : "ma-threads"}>
        {visible.map((group) => (
          <li key={group.parent.id}>
            {note(group.parent)}
            {renderPage(group.children, group.parent.id)}
          </li>
        ))}
        {remaining > 0 && (
          <li>
            <button
              className="ma-page-more"
              type="button"
              aria-label={
                parent
                  ? more +
                    " to " +
                    (state.byId.get(parent)?.author ?? "this comment") +
                    ", " +
                    remaining +
                    " remaining"
                  : more + ", " + remaining + " remaining"
              }
              onClick={() =>
                setPages((old) => {
                  const limits = new Map(
                    old.post === look.slug ? old.limits : undefined,
                  );
                  limits.set(parent, (limits.get(parent) ?? size) + size);
                  return {
                    post: look.slug,
                    limits,
                    lastAdded: old.post === look.slug ? old.lastAdded : null,
                  };
                })
              }
            >
              {more} ({remaining})
            </button>
          </li>
        )}
      </ul>
    );
  }
  return (
    <section
      className="ma-discussion"
      aria-label={"Discussion on " + look.title}
    >
      {!state.groups.length && (
        <p className="ma-no-discussion">
          Start a conversation about this look.
        </p>
      )}
      {renderPage(state.groups, null)}
      {actor.id === "guest" ? (
        <button
          type="button"
          className="ma-follow"
          onClick={() => requireActor(commentPath(null))}
        >
          Choose an account to comment
        </button>
      ) : (
        <form className="ma-comment-compose" onSubmit={send}>
          {parentId && (
            <div className="ma-reply-target">
              Replying to {replyTo?.author ?? "a removed comment"}
              <button
                type="button"
                onClick={() => {
                  setParentId(null);
                  input.current?.focus();
                }}
              >
                Cancel reply
              </button>
            </div>
          )}
          <label className="ma-comment-field">
            <span className="ma-social-sr">
              {parentId ? "Write a reply" : "Write a comment"}
            </span>
            <textarea
              ref={input}
              rows={2}
              value={text}
              maxLength={maxCommentLength}
              placeholder={parentId ? "Write a reply…" : "Add a comment…"}
              onChange={(e) => {
                setText(e.target.value);
                setStatus("");
                setError(false);
              }}
            />
          </label>
          <div className="ma-compose-foot">
            <small>
              {state.temporary
                ? "Storage unavailable. Your activity lasts for this visit."
                : "Sample thread. Your additions stay on this device."}
            </small>
            <button
              type="submit"
              disabled={!text.trim()}
              className="ma-post-comment"
            >
              {parentId ? "Post reply" : "Post comment"}
            </button>
          </div>
          <span
            className={error ? "ma-comment-error" : "ma-social-sr"}
            role="status"
          >
            {status}
          </span>
        </form>
      )}
    </section>
  );
}

function PostPanel({
  look,
  onClose,
  initial,
}: {
  look: Look;
  onClose: () => void;
  initial: "comments" | "services";
}) {
  const [active, setActive] = useState(initial);
  const offers = getAttachedServices(look.slug);
  const isComments = active === "comments";
  return (
    <Panel title={look.title} onClose={onClose}>
      <p className="ma-panel-maker">
        Posted by <Link href={profilePath(look.makerSlug)}>{look.maker}</Link>
      </p>
      <div className="ma-thread-switch" role="group" aria-label="Post views">
        <button
          type="button"
          aria-pressed={isComments}
          onClick={() => setActive("comments")}
        >
          Comments
        </button>
        <button
          type="button"
          aria-pressed={!isComments}
          onClick={() => setActive("services")}
        >
          Services
        </button>
      </div>
      <div hidden={!isComments}>
        <Discussion look={look} />
      </div>
      {!isComments && (
        <div className="ma-service-pane">
          {look.slug.startsWith("device:") ? (
            <Link
              className="ma-service-open"
              href={
                "/post/?owner=" +
                encodeURIComponent(look.makerSlug) +
                "&id=" +
                encodeURIComponent(look.slug.split(":").slice(2).join(":"))
              }
            >
              View post and offerings
            </Link>
          ) : (
            <Services look={look} services={offers} />
          )}
        </div>
      )}
    </Panel>
  );
}

export function SocialActions({
  look,
  onComments,
  sharePath,
}: {
  look: Look;
  onComments?: () => void;
  sharePath?: string;
}) {
  const { liked, localLikes, toggleLike, commentCount, temporary } =
    usePostSocial(look.slug);
  const saved = useSaved();
  const kept = saved.ids.includes(look.slug);
  const [panel, setPanel] = useState<"comments" | "share" | null>(null);
  const [status, setStatus] = useState("");
  const [manualUrl, setManualUrl] = useState("");
  async function share() {
    const url = new URL(
      sharePath ?? "/look/" + encodeURIComponent(look.slug) + "/",
      window.location.origin,
    ).href;
    if (navigator.share) {
      try {
        await navigator.share({ title: look.title + " by " + look.maker, url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setStatus("Post link copied.");
    } catch {
      setManualUrl(url);
      setPanel("share");
    }
  }
  return (
    <div className="ma-social-block">
      <div
        className="ma-social-actions"
        role="group"
        aria-label={"Actions for " + look.title}
      >
        <button
          type="button"
          className={"ma-social-icon ma-heart" + (liked ? " ma-is-liked" : "")}
          aria-pressed={liked}
          aria-label={(liked ? "Unlike " : "Like ") + look.title}
          onClick={() => {
            toggleLike();
            setStatus("");
          }}
          title="Sample likes plus reactions on this device"
        >
          <Glyph name="heart" filled={liked} />
          <span>{sampleLikes(look.slug) + localLikes}</span>
        </button>
        <button
          type="button"
          className="ma-social-icon"
          aria-label={
            "Open comments on " + look.title + ", " + commentCount + " comments"
          }
          onClick={() => {
            setStatus("");
            if (onComments) onComments();
            else setPanel("comments");
          }}
        >
          <Glyph name="comments" />
          <span>{commentCount}</span>
        </button>
        <button
          type="button"
          className="ma-social-icon"
          aria-label={"Share " + look.title}
          onClick={share}
        >
          <Glyph name="share" />
        </button>
        <button
          type="button"
          className={
            "ma-social-icon ma-social-bookmark" + (kept ? " ma-is-kept" : "")
          }
          aria-pressed={kept}
          aria-label={(kept ? "Unsave " : "Save ") + look.title}
          onClick={() => {
            saved.toggle(look.slug);
            setStatus("");
          }}
        >
          <Glyph name="bookmark" filled={kept} />
        </button>
      </div>
      <ReportButton
        compact
        kind="post"
        targetId={look.slug}
        label={look.title}
        ownerId={look.makerSlug}
      />
      {(status || temporary || saved.temporary) && (
        <p className="ma-social-feedback" role="status">
          {status ||
            "Browser storage is unavailable. Changes last for this visit."}
        </p>
      )}
      {panel === "comments" && (
        <PostPanel
          look={look}
          onClose={() => setPanel(null)}
          initial="comments"
        />
      )}
      {panel === "share" && (
        <Panel title="Share this post" onClose={() => setPanel(null)}>
          <label className="ma-share-field">
            Select and copy this link
            <input
              readOnly
              value={manualUrl}
              onFocus={(e) => e.target.select()}
            />
          </label>
        </Panel>
      )}
    </div>
  );
}
