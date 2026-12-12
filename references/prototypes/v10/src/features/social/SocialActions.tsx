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
import { makers, type Look } from "@/data/catalog";
import StyleReference from "../feed/StyleReference";
import { Avatar } from "../feed/PostMedia";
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
  | "like"
  | "comments"
  | "share"
  | "bookmark"
  | "check"
  | "plus"
  | "close"
  | "send";
const glyphs: Record<GlyphName, string> = {
  like: "M12 20.8C10.3 19.7 2.3 14.5 2.3 8.7a5.35 5.35 0 0 1 9.7-3.1 5.35 5.35 0 0 1 9.7 3.1c0 5.8-8 11-9.7 12.1Z",
  comments:
    "M12 3C6.5 3 2.5 6.6 2.5 11.4c0 2.3.9 4.1 2.5 5.6l-1.1 4.2 5-1.8q1.5.4 3.1.4c5.5 0 9.5-3.6 9.5-8.4S17.5 3 12 3ZM8 11.5h.1m3.8 0h.2m3.8 0h.1",
  share:
    "M7 13c0-4.2 2.8-6.9 7.7-6.9H21m-4.6-4.2L21 6.1l-4.6 4.4M3 10v7.3c0 2 1.4 3.3 3.5 3.3h10c2.1 0 3.5-1.3 3.5-3.3V15",
  bookmark:
    "M5 20.7V5.5C5 3.7 6 2.8 7.8 2.8h8.4c1.8 0 2.8.9 2.8 2.7v15.2c0 .4-.4.6-.8.4L12 17l-6.2 4.1c-.4.2-.8 0-.8-.4Z",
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

export function Discussion({
  look,
  initialReply = null,
  focusComposer = false,
}: {
  look: Look;
  initialReply?: string | null;
  focusComposer?: boolean;
}) {
  const state = usePostSocial(look.slug);
  const actor = useActor();
  const [text, setText] = useState("");
  const [parentId, setParentId] = useState<string | null>(initialReply);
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
  useEffect(() => {
    if (focusComposer) revealComposer(input.current);
  }, [focusComposer]);
  const replyTo = state.comments.find(
    (item) => item.id === parentId && !item.deleted,
  );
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
                  <span>Original poster</span>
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
          onClick={() => requireActor(commentPath(replyTo?.id ?? null))}
        >
          {replyTo
            ? "Choose an account to reply"
            : "Choose an account to comment"}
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
  compose,
}: {
  look: Look;
  compose?: { parent: string | null };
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
        <Discussion
          look={look}
          initialReply={compose?.parent}
          focusComposer={!!compose}
        />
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

/** Use the same moderated thread as the discussion dialog. Do not reveal
 * fixture text while browser-specific blocking and reporting still load. */
export function FeedConversation({ look }: { look: Look }) {
  const { groups, ready } = usePostSocial(look.slug);
  const [compose, setCompose] = useState<{ parent: string | null } | null>(
    null,
  );
  let item: ThreadComment | undefined;
  if (ready) {
    for (let i = groups.length - 1; i >= 0; i--) {
      const { parent } = groups[i];
      if (parent.deleted || !parent.body.trim()) continue;
      item = parent;
      break;
    }
  }
  const portrait =
    item?.ownerId &&
    (item.ownerId === "personal" ||
      makers.some((maker) => maker.makerSlug === item?.ownerId))
      ? item.ownerId
      : undefined;
  return (
    <div className="ma-preview">
      {item && (
        <div className="ma-preview-note">
          {portrait ? (
            <Avatar makerSlug={portrait} size={29} />
          ) : (
            <Initial author={item.author} />
          )}
          <p>
            <strong>{item.author}</strong> {item.body}
          </p>
        </div>
      )}
      <button
        className="ma-preview-link"
        type="button"
        aria-haspopup="dialog"
        onClick={() => setCompose({ parent: item?.id ?? null })}
      >
        {item ? "Reply…" : "Add a comment…"}
        <span className="ma-social-sr">
          {item ? " to " + item.author : ""} on {look.title}
        </span>
      </button>
      {compose && (
        <PostPanel
          look={look}
          initial="comments"
          compose={compose}
          onClose={() => setCompose(null)}
        />
      )}
    </div>
  );
}

export function SocialActions({
  look,
  onComments,
  sharePath,
  selectedFrame = 0,
}: {
  look: Look;
  onComments?: () => void;
  sharePath?: string;
  selectedFrame?: number;
}) {
  const { liked, localLikes, toggleLike, commentCount, temporary } =
    usePostSocial(look.slug);
  const likeCountId = useId();
  const saved = useSaved();
  const kept = saved.ids.includes(look.slug);
  const [panel, setPanel] = useState<"comments" | "share" | null>(null);
  const [status, setStatus] = useState("");
  const [manualUrl, setManualUrl] = useState("");
  async function share() {
    setStatus("");
    if (!sharePath) {
      setPanel("share");
      return;
    }
    // Device and community posts retain their original, non-catalogue URLs.
    const url = new URL(sharePath, window.location.origin).href;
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
          className={"ma-social-icon ma-like" + (liked ? " ma-is-liked" : "")}
          aria-pressed={liked}
          aria-describedby={likeCountId}
          aria-label={(liked ? "Unlike " : "Like ") + look.title}
          onClick={() => {
            toggleLike();
            setStatus("");
          }}
          title="Sample likes plus reactions on this device"
        >
          <Glyph name="like" filled={liked} />
          <span id={likeCountId}>
            {sampleLikes(look.slug) + localLikes}
            <span className="ma-social-sr">
              {" "}
              likes including sample reactions
            </span>
          </span>
        </button>
        <button
          type="button"
          className="ma-social-icon ma-comments"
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
          className="ma-social-icon ma-share"
          aria-label={"Share " + look.title}
          aria-haspopup={sharePath ? undefined : "dialog"}
          title="Share"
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
          title={kept ? "Remove from saved" : "Save"}
          aria-label={
            (kept ? "Unsave " : "Save ") + look.title + (kept ? ", saved" : "")
          }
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
      {panel === "share" && !sharePath && (
        <StyleReference
          look={look}
          initialFrame={selectedFrame}
          onDismiss={() => setPanel(null)}
        />
      )}
      {panel === "share" && sharePath && (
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
