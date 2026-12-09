"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import { activeAccounts, destination, getActorPlan, setSession } from "./actor";
import { useActor } from "./useActor";
import "./account.css";

export default function AccountChooser({ returnTo }: { returnTo?: string }) {
  const actor = useActor();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [issue, setIssue] = useState("");
  function select(id: string) {
    try {
      setSession(id);
      const to =
        id === "guest"
          ? "/"
          : destination(
              returnTo
                ? location.pathname + location.search + location.hash
                : (new URLSearchParams(location.search).get("next") ?? "/me/"),
            );
      location.replace(to);
    } catch {
      setIssue("Enable session storage in this browser to choose an account.");
    }
  }
  const item = (account: (typeof activeAccounts)[number]) => (
    <button
      key={account.id}
      className="ac-account"
      onClick={() => select(account.id)}
    >
      <span aria-hidden="true" className="ac-initial">
        {account.name
          .split(" ")
          .map((x) => x[0])
          .slice(0, 2)
          .join("")}
      </span>
      <span>
        <strong>{account.name}</strong>
        <small>
          {account.kind} · {ready ? getActorPlan(account.id) : account.plan}
          {actor.id === account.id ? " · Current account" : ""}
        </small>
      </span>
      <span aria-hidden="true">›</span>
    </button>
  );
  return (
    <div className="ac-page ac-chooser">
      <h1>Choose an account</h1>
      <p>
        These preview accounts stay in this browser. Choose whose name appears
        on posts, comments and enquiries.
      </p>
      <div className="ac-list">{activeAccounts.slice(0, 2).map(item)}</div>
      <details>
        <summary>Try a sample creator’s account</summary>
        <div className="ac-list">{activeAccounts.slice(2).map(item)}</div>
      </details>
      {actor.id !== "guest" ? (
        <button className="ac-text" onClick={() => select("guest")}>
          Switch to guest browsing
        </button>
      ) : (
        <Link className="ac-text" href="/">
          Browse as a guest
        </Link>
      )}
      <p role="status">{issue}</p>
    </div>
  );
}
