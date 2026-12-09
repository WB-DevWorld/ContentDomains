"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import { activeAccounts, destination, getActorPlan, setSession } from "./actor";
import { useActor } from "./useActor";
import Icon from "@/components/Icon";
import AccountPortrait from "./AccountPortrait";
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
      aria-current={actor.id === account.id ? "true" : undefined}
      onClick={() => select(account.id)}
    >
      <AccountPortrait account={account} />
      <span>
        <strong>{account.name}</strong>
        <small>
          {account.kind} · {ready ? getActorPlan(account.id) : account.plan}
          {actor.id === account.id ? " · Current account" : ""}
        </small>
      </span>
      <Icon
        name={actor.id === account.id ? "check" : "down"}
        size={20}
        style={
          actor.id === account.id ? undefined : { transform: "rotate(-90deg)" }
        }
      />
    </button>
  );
  return (
    <div className="ac-page ac-chooser">
      <h1>Choose an account</h1>
      <p>
        {returnTo?.replace(/\/$/, "") === "/studio"
          ? "Any account can post. Choose the name to show on your post. Each account has a private draft."
          : "Choose whose name appears on posts, comments and enquiries."}
      </p>
      <div className="ac-list">{activeAccounts.slice(0, 2).map(item)}</div>
      <details
        open={activeAccounts
          .slice(2)
          .some((account) => account.id === actor.id)}
      >
        <summary>
          <Icon name="makers" size={20} />
          More sample accounts
          <Icon name="down" size={19} />
        </summary>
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
      <p className="ac-preview-note">
        Preview accounts and their activity stay in this browser.
      </p>
      <p role="status">{issue}</p>
    </div>
  );
}
