"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useHiddenPosts } from "../activity/useActivity";
import { SocialActions, Discussion } from "../social/SocialActions";
import { useRef } from "react";
import { looks, type Look } from "../../data/catalog";
import {
  getFollows,
  followChangeEvent,
  toggleFollow,
  isBlocked,
} from "../account/follows";
import { useActor } from "../account/useActor";
import {
  editorialAccounts,
  focuses,
  seedAccount,
  type EditorialAccount,
} from "./seed";
import { listWorks, worksChange, type SeedWork } from "./review";
import "./community.css";

export function useWorks() {
  const [works, setWorks] = useState<SeedWork[]>([]);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    const load = () =>
      listWorks()
        .then((items) => {
          if (active) {
            setWorks(items);
            setError("");
            setLoaded(true);
          }
        })
        .catch(() => {
          if (active) {
            setError("This browser could not open its reviewed seed works.");
            setLoaded(true);
          }
        });
    void load();
    const updated = (e: StorageEvent) => {
      if (e.key === worksChange) void load();
    };
    window.addEventListener("storage", updated);
    window.addEventListener(worksChange, load);
    return () => {
      active = false;
      window.removeEventListener("storage", updated);
      window.removeEventListener(worksChange, load);
    };
  }, []);
  return { works, error, loaded };
}
function useObjectMedia(blob?: Blob) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) {
      setUrl("");
      return;
    }
    const source = URL.createObjectURL(blob);
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [blob]);
  return url;
}
const href = (account: EditorialAccount) =>
  "/community/?account=" + encodeURIComponent(account.id);
function Initials({ account }: { account: EditorialAccount }) {
  return (
    <span
      aria-hidden="true"
      className={
        "community-initial hue-" + (editorialAccounts.indexOf(account) % 5)
      }
    >
      {account.name
        .split(" ")
        .slice(0, 2)
        .map((word) => word[0])
        .join("")}
    </span>
  );
}
export function WorkCard({
  work,
  account,
}: {
  work: SeedWork;
  account: EditorialAccount;
}) {
  const src = useObjectMedia(work.image);
  return (
    <Link
      href={href(account) + "&work=" + encodeURIComponent(work.briefId)}
      className="community-media-card"
    >
      {src && <img src={src} alt={work.alt} loading="lazy" />}
      <strong>{work.title}</strong>
    </Link>
  );
}
function WorkDetail({
  work,
  account,
}: {
  work: SeedWork;
  account: EditorialAccount;
}) {
  const image = useObjectMedia(work.image);
  const audio = useObjectMedia(work.audio);
  const discussion = useRef<HTMLDetailsElement>(null);
  const look: Look = {
    slug: "editorial:" + work.briefId,
    title: work.title,
    maker: account.name,
    makerSlug: account.id,
    category: account.focus,
    area: account.area,
    country: "Ghana",
    image,
    alt: work.alt,
    description: work.article,
    collection: account.collection,
  };
  return (
    <article className="community-work">
      <Link className="community-back" href={href(account)}>
        ← {account.collection}
      </Link>
      {image && (
        <img className="community-hero-img" src={image} alt={work.alt} />
      )}
      <h1>{work.title}</h1>
      <SocialActions
        look={look}
        sharePath={href(account) + "&work=" + encodeURIComponent(work.briefId)}
        onComments={() => {
          if (discussion.current) {
            discussion.current.open = true;
            discussion.current.scrollIntoView({ block: "nearest" });
          }
        }}
      />
      <p>AI-generated hairstyle concept · Matlao-curated</p>
      <p>{account.area}, Ghana is the inspiration area for this concept.</p>
      {audio && (
        <audio
          controls
          preload="metadata"
          src={audio}
          aria-label="Staff narration"
        />
      )}
      <details>
        <summary>Read the narration</summary>
        <p>{work.transcript}</p>
      </details>
      <h2>About the look</h2>
      <p>{work.article}</p>
      <details ref={discussion}>
        <summary>Comments</summary>
        <Discussion look={look} />
      </details>
    </article>
  );
}
const associatedCategory: Record<string, string> = {
  Cornrows: "Braids",
  Twists: "Natural",
  Updos: "Braids",
  Wigs: "Silk press",
  Waves: "Cuts",
};
export default function Community() {
  const search = useSearchParams();
  const account = seedAccount(search.get("account") || "");
  const { works, error, loaded } = useWorks();
  const actor = useActor();
  const hidden = useHiddenPosts();
  const [ids, setIds] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [focus, setFocus] = useState("All");
  const [limit, setLimit] = useState(16);
  useEffect(() => {
    const update = () => setIds(getFollows(actor.id));
    update();
    window.addEventListener(followChangeEvent, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(followChangeEvent, update);
      window.removeEventListener("storage", update);
    };
  }, [actor.id]);
  useEffect(() => {
    setStatus("");
  }, [account?.id]);
  function followButton(member: EditorialAccount) {
    const following = ids.includes(member.id);
    return (
      <button
        aria-pressed={following}
        aria-label={(following ? "Unfollow " : "Follow ") + member.name}
        className={"community-follow " + (following ? "on" : "")}
        onClick={() => {
          const issue = toggleFollow(member.id);
          setStatus(
            issue ||
              (following ? "Unfollowed " : "Following ") + member.name + ".",
          );
        }}
      >
        {following ? "Following" : "Follow"}
      </button>
    );
  }
  const feedback = (
    <p className="community-message" role="status">
      {status || error}
    </p>
  );
  if (search.has("account") && !account)
    return (
      <div className="community-page">
        <h1>Account unavailable</h1>
        <Link className="community-back" href="/community/">
          Browse curated accounts
        </Link>
      </div>
    );
  if (account && isBlocked(actor.id, account.id))
    return (
      <div className="community-page">
        <h1>Account unavailable</h1>
        <Link className="community-back" href="/community/">
          Browse curated accounts
        </Link>
      </div>
    );
  if (account) {
    const ownWorks = works.filter(
      (w) =>
        w.briefId.startsWith(account.id + "/") &&
        !hidden.includes("editorial:" + w.briefId),
    );
    const selected = ownWorks.find((w) => w.briefId === search.get("work"));
    if (search.has("work") && !loaded)
      return (
        <p className="community-page" role="status">
          Opening reviewed work…
        </p>
      );
    if (search.has("work") && !selected)
      return (
        <div className="community-page">
          <h1>Work unavailable on this device</h1>
          <Link className="community-back" href={href(account)}>
            Open {account.collection}
          </Link>
        </div>
      );
    const references = looks.filter(
      (look) =>
        !hidden.includes(look.slug) &&
        !isBlocked(actor.id, look.makerSlug) &&
        look.category === (associatedCategory[account.focus] || account.focus),
    );
    return (
      <div className="community-page">
        {selected ? (
          <WorkDetail work={selected} account={account} />
        ) : (
          <>
            <Link className="community-back" href="/community/">
              ← Curated accounts
            </Link>
            <header className="community-profile">
              <Initials account={account} />
              <div>
                <span>Managed by Matlao</span>
                <h1>{account.name}</h1>
                <p>
                  {account.focus} · {account.area}, Ghana
                </p>
              </div>
              {followButton(account)}
            </header>
            {feedback}
            <section className="community-collection">
              <h2>{account.collection}</h2>
              {ownWorks.length ? (
                <div className="community-media-grid">
                  {ownWorks.map((w) => (
                    <WorkCard key={w.briefId} work={w} account={account} />
                  ))}
                </div>
              ) : (
                <p>
                  This preview collection has no reviewed original works yet.
                </p>
              )}
            </section>
            <section className="community-collection">
              <h2>Reference collection</h2>
              <p>Hair references from the prototype’s sample creators.</p>
              <div className="community-media-grid">
                {references.map((look) => (
                  <Link
                    className="community-media-card"
                    key={look.slug}
                    href={"/look/" + look.slug + "/"}
                  >
                    <img src={look.image} alt={look.alt} loading="lazy" />
                    <strong>{look.title}</strong>
                    <small>{look.maker}</small>
                  </Link>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    );
  }
  const filtered = editorialAccounts.filter(
    (member) =>
      (focus === "All" || focus === member.focus) &&
      [member.name, member.area, member.focus]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      !isBlocked(actor.id, member.id),
  );
  return (
    <div className="community-page">
      <header>
        <h1>Curated accounts</h1>
        <p>
          Follow a Matlao edit for its take on hair, from curved partings to
          sculpted crops.
        </p>
        <Link className="community-back" href="/discover-people/">
          Find more people →
        </Link>
      </header>
      <div className="community-filters">
        <label>
          Search
          <input
            type="search"
            placeholder="Name, style or area"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(16);
            }}
          />
        </label>
        <label>
          Style
          <select
            value={focus}
            onChange={(e) => {
              setFocus(e.target.value);
              setLimit(16);
            }}
          >
            <option>All</option>
            {focuses.map((style) => (
              <option key={style}>{style}</option>
            ))}
          </select>
        </label>
      </div>
      {feedback}
      <div className="community-members">
        {filtered.slice(0, limit).map((member) => (
          <article key={member.id} className="community-member">
            <Link href={href(member)}>
              <Initials account={member} />
              <span>
                <strong>{member.name}</strong>
                <small>
                  {member.focus} · {member.area}
                </small>
              </span>
            </Link>
            {followButton(member)}
          </article>
        ))}
      </div>
      {!filtered.length && <p>No accounts match these filters.</p>}
      {limit < filtered.length && (
        <button className="community-more" onClick={() => setLimit(limit + 16)}>
          Show more accounts
        </button>
      )}
    </div>
  );
}
