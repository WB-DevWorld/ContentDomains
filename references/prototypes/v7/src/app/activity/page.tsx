"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import { useActor } from "@/features/account/useActor";
import { getAccount } from "@/features/account/actor";
import { isBlocked } from "@/features/account/follows";
import { useFollow } from "@/features/social/social-store";
import { useActivity } from "@/features/activity/useActivity";
import {
  threads,
  messages,
  reply,
  closeThread,
  threadStatus,
  myReports,
  appealReport,
  notices,
} from "@/features/activity/activity-store";
import { ReportButton } from "@/features/activity/ReportButton";
import "@/features/account/account.css";

const tabs = ["Updates", "Enquiries", "Reports"] as const;
type Tab = (typeof tabs)[number];
function when(time: number) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(time);
}
export default function Activity() {
  const actor = useActor(),
    graph = useFollow(),
    ready = useActivity();
  const [tab, setTab] = useState<Tab>("Updates"),
    [opened, setOpen] = useState(""),
    [newText, setText] = useState(""),
    [info, setInfo] = useState("");
  const [appeals, setAppeals] = useState<Record<string, string>>({});
  useEffect(() => {
    function read() {
      const query = new URLSearchParams(location.search);
      const thread = query.get("thread");
      setTab(
        thread
          ? "Enquiries"
          : (tabs.find((t) => t.toLowerCase() === query.get("tab")) ??
              "Updates"),
      );
      setOpen(thread ?? "");
      setText("");
    }
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  function go(t: Tab, id = "") {
    setTab(t);
    setOpen(id);
    setText("");
    setInfo("");
    history.pushState(
      null,
      "",
      "/activity/?" +
        (id ? "thread=" + encodeURIComponent(id) : "tab=" + t.toLowerCase()),
    );
  }
  const all = ready ? threads() : [],
    reports = ready ? myReports() : [],
    updates = ready ? notices() : [];
  const active = all.find((t) => t.id === opened);
  const incoming = all.filter((t) => t.offer.providerId === actor.id);
  const recentReplies = all
    .flatMap((t) =>
      messages(t.id)
        .filter((m) => m.by !== actor.id)
        .map((m) => ({ t, m })),
    )
    .sort((a, b) => b.m.at - a.m.at);
  function act(fn: () => void) {
    try {
      fn();
      setInfo("");
    } catch (e) {
      setInfo(e instanceof Error ? e.message : "Could not save this change.");
    }
  }
  return (
    <div className="ac-page">
      <header>
        <p className="ac-context">
          {actor.name} · {actor.kind}
        </p>
        <h1>Activity</h1>
      </header>
      <div role="group" aria-label="Activity views" className="ac-tabs">
        {tabs.map((t) => (
          <button aria-pressed={tab === t} onClick={() => go(t)} key={t}>
            {t}
          </button>
        ))}
      </div>
      {tab === "Updates" && (
        <section>
          <h2>Latest updates</h2>
          {!updates.length &&
            !incoming.length &&
            !graph.incoming.length &&
            !recentReplies.length && (
              <p>
                Your new followers, enquiries and publishing updates appear
                here.
              </p>
            )}
          {updates.map((n) => (
            <article key={n.id} className="ac-card">
              <strong>{n.text}</strong>
              <small>{when(n.at)}</small>
              {n.href?.startsWith("/") && !n.href.startsWith("//") && (
                <Link className="ac-text" href={n.href}>
                  View post
                </Link>
              )}
            </article>
          ))}
          {recentReplies.map(({ t, m }) => (
            <button
              className="ac-thread"
              key={m.id}
              onClick={() => go("Enquiries", t.id)}
            >
              <span>
                <strong>{getAccount(m.by).name} replied</strong>
                <small>
                  {t.offer.title} · {when(m.at)}
                </small>
              </span>
              <span>›</span>
            </button>
          ))}
          {incoming.map((t) => (
            <button
              className="ac-thread"
              key={t.id}
              onClick={() => go("Enquiries", t.id)}
            >
              <span>
                <strong>{getAccount(t.sender).name} sent an enquiry</strong>
                <small>
                  {t.offer.title} · {when(t.created)}
                </small>
              </span>
              <span>›</span>
            </button>
          ))}
          {graph.incoming.map((id) => (
            <p className="ac-card" key={id}>
              <strong>{getAccount(id).name}</strong> follows you.
            </p>
          ))}
          <Link className="ac-text" href="/discover-people/">
            Find accounts to follow
          </Link>
        </section>
      )}
      {tab === "Enquiries" && (
        <section>
          {opened ? (
            <>
              <button className="ac-text" onClick={() => go("Enquiries")}>
                ‹ All enquiries
              </button>
              {!active ? (
                <p>This enquiry is unavailable for this account.</p>
              ) : (
                <>
                  <h2>{active.offer.title}</h2>
                  <p>
                    Service or product enquiries stay in this browser. Switch
                    preview accounts to read the other participant’s reply.
                  </p>
                  <div className="ac-banner">
                    <strong>{active.offer.providerName}</strong>
                    <small>
                      {active.offer.kind} · {active.offer.locality} ·{" "}
                      {threadStatus(active)}
                      {active.offer.priceLabel
                        ? " · " + active.offer.priceLabel
                        : ""}
                    </small>
                  </div>
                  <div className="ac-conversation">
                    {[
                      {
                        id: active.id,
                        by: active.sender,
                        text: active.first,
                        at: active.created,
                      },
                      ...messages(active.id),
                    ].map((m) => (
                      <article
                        className={
                          m.by === actor.id ? "ac-bubble ac-own" : "ac-bubble"
                        }
                        key={m.id}
                      >
                        <strong>{getAccount(m.by).name}</strong>
                        <p>{m.text}</p>
                        <small>{when(m.at)}</small>
                      </article>
                    ))}
                  </div>
                  {!active.closed &&
                    !active.reported &&
                    !isBlocked(active.sender, active.offer.providerId) && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          act(() => {
                            reply(active.id, newText);
                            setText("");
                          });
                        }}
                      >
                        <label>
                          Your reply
                          <textarea
                            value={newText}
                            required
                            rows={2}
                            maxLength={1600}
                            onChange={(e) => setText(e.target.value)}
                          />
                        </label>
                        <button
                          className="ac-button"
                          disabled={!newText.trim()}
                        >
                          Send reply
                        </button>
                      </form>
                    )}
                  <div className="ac-chips">
                    {!active.closed && !active.reported && (
                      <button onClick={() => act(() => closeThread(active.id))}>
                        Close enquiry
                      </button>
                    )}
                    <ReportButton
                      kind="enquiry"
                      targetId={active.id}
                      label={active.offer.title + " enquiry"}
                      ownerId={
                        actor.id === active.sender
                          ? active.offer.providerId
                          : active.sender
                      }
                    />
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <h2>Your enquiries</h2>
              {!all.length && (
                <p>
                  Open an offering on a post and choose Enquire to start a
                  private preview thread.
                </p>
              )}
              {all.map((t) => (
                <button
                  key={t.id}
                  className="ac-thread"
                  onClick={() => go("Enquiries", t.id)}
                >
                  <span>
                    <strong>{t.offer.title}</strong>
                    <small>
                      {
                        getAccount(
                          t.sender === actor.id ? t.offer.providerId : t.sender,
                        ).name
                      }{" "}
                      · {when(t.created)}
                    </small>
                  </span>
                  <span>{threadStatus(t)} ›</span>
                </button>
              ))}
            </>
          )}
        </section>
      )}
      {tab === "Reports" && (
        <section>
          <h2>Your report receipts</h2>
          {reports.length === 0 && (
            <p>Reports you submit appear here with their review status.</p>
          )}
          {reports.map((r) => (
            <article className="ac-card" key={r.id}>
              <small>
                {r.kind} · {r.state} · {r.id.slice(0, 8)}
              </small>
              <h3>{r.label}</h3>
              <p>
                {r.reason} · {when(r.created)}
              </p>
              {r.detail && <p>{r.detail}</p>}
              {r.decision && <p>Decision · {r.decision}</p>}
              {r.state === "Reviewed" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    act(() => appealReport(r.id, appeals[r.id] ?? ""));
                  }}
                >
                  <label>
                    Why should this be reviewed again?
                    <textarea
                      maxLength={800}
                      required
                      value={appeals[r.id] ?? ""}
                      onChange={(e) =>
                        setAppeals({ ...appeals, [r.id]: e.target.value })
                      }
                    />
                  </label>
                  <button className="ac-button">Request another review</button>
                </form>
              )}
            </article>
          ))}
        </section>
      )}
      <p role="status">{info}</p>
    </div>
  );
}
