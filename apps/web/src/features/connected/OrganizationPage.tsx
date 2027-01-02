"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api, ApiError, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";

type State = { deletion: { dueAt: string; givesUpCredit?: boolean } | null; deactivatedAt?: string | null; deactivatedBy?: string | null; deactivationReason?: string | null; wallet?: { balanceMinor: number; currency: string } | null; canGiveUpCredit?: boolean };
const longDate = (value: string) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

/** An organisation's owners hide its page, or close it with 30 days to change their mind (M-244). Its team reads what was decided. */
export function OrganizationPage() {
  const { session } = useSession();
  const owner = session?.account.role === "owner";
  const status = useResource<State>(session ? "/api/me/deletion" : null, session?.account.id ?? "guest");
  const [busy, setBusy] = useState<"" | "hide" | "close" | "keep">("");
  const [issue, setIssue] = useState("");
  const [note, setNote] = useState("");
  const [closing, setClosing] = useState(false);
  const [givingUp, setGivingUp] = useState(false);
  const question = useRef<HTMLHeadingElement>(null);
  const result = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (closing) question.current?.focus(); }, [closing]);
  if (!session) return null;
  const name = session.account.displayName;
  const data = status.data;
  const deletion = data?.deletion ?? null;
  const byStaff = data?.deactivatedBy === "moderation";
  const hidden = Boolean(data?.deactivatedAt);
  const held = data?.wallet && data.wallet.balanceMinor > 0 ? data.wallet : null;
  const amount = held ? `${held.currency} ${(held.balanceMinor / 100).toFixed(2)}` : "";
  const mayGiveUp = held !== null && data?.canGiveUpCredit === true;
  // Nothing to decide and nothing to know: most of the team sees no section here.
  if (!owner && !deletion && !hidden) return null;
  async function send(what: "hide" | "close" | "keep", path: string, method: "POST" | "DELETE", done: string, body?: unknown) {
    if (!session || busy) return;
    setBusy(what); setIssue(""); setNote("");
    try {
      await api(path, { method, csrfToken: session.csrfToken, ...(body ? { body } : {}) });
      setClosing(false); setGivingUp(false); setNote(done); status.reload();
      // The pressed button goes away, so the result takes the focus.
      requestAnimationFrame(() => result.current?.focus());
    } catch (error) { if (!(error instanceof ApiError && error.code === "identity_not_confirmed")) setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  return <section className="ct-your-data" id="your-data" aria-labelledby="your-data-heading">
    <div className="ct-section-heading"><h2 id="your-data-heading">This page</h2></div>
    {status.loading && !data ? <p className="ct-muted">Checking the page…</p> : status.error ? <p className="ct-error-text" role="alert">{status.error} <button type="button" className="ct-text-button" onClick={status.reload}>Try again</button></p> : <>
      {deletion ? <div className="ct-deletion-pending" role="status"><strong>{name}’s page will be closed on {longDate(deletion.dueAt)}.</strong>
        <p>Until then it is hidden, and nobody new can book. Bookings you already have go on. On that day its posts, photos, services and followers are removed, and bookings still ahead then are cancelled and their fees refunded to your clients.{deletion.givesUpCredit && " What is left in its wallet is given up then."}{held && !deletion.givesUpCredit && ` Its wallet now holds ${amount}. Spend it before that day, or the page is only hidden and not closed.`}</p>
        {owner ? <button className="ct-button" type="button" disabled={Boolean(busy)} onClick={() => void send("keep", "/api/me/deletion", "DELETE", "The page stays.")}>{busy === "keep" ? "Keeping…" : "Keep the page"}</button> : <p>Only an owner can keep it.</p>}</div>
      : byStaff ? <div className="ct-data-row ct-data-danger"><div><strong>Matlao deactivated this page</strong><small>For breaking the community rules{data?.deactivationReason ? `: ${data.deactivationReason}` : ""}. It is hidden from everyone. Contact support to ask for a review.</small></div><Link className="ct-button ct-button-soft" href="/help/contact/">Contact support</Link></div>
      : <div className="ct-data-row"><div><strong>{hidden ? "This page is hidden" : "Hide this page"}</strong><small>{hidden
          ? `Since ${longDate(data!.deactivatedAt!)} nobody outside your team can see it, and nobody can book. Followers are kept.${owner ? "" : " Only an owner can show it again."}`
          : "Nobody outside your team sees the page or its posts, and nobody can book. Followers and everything else are kept, bookings you already have go on, and you can show it again at any time."}</small></div>
        {owner && <button className="ct-button ct-button-soft" type="button" disabled={Boolean(busy)} onClick={() => void send("hide", "/api/me/deactivation", hidden ? "DELETE" : "POST", hidden ? "The page is shown again. Posts that were public are public again." : "The page is hidden.")}>{busy === "hide" ? "Working…" : hidden ? "Show the page again" : "Hide the page"}</button>}</div>}
      {owner && !deletion && (held && !mayGiveUp ? <div className="ct-data-row ct-data-danger"><div><strong>Close this page</strong><small>Its wallet holds {amount}, so it can’t be closed yet. Wallet money can’t be withdrawn or refunded. Spend it first on a plan or promotions, or hide the page instead. If nothing is sold where you are, <Link href="/help/contact/">write to us</Link>.</small></div><Link className="ct-text-link" href="/wallet/">Open wallet</Link></div>
        : !closing ? <div className="ct-data-row ct-data-danger"><div><strong>Close this page</strong><small>It is hidden at once, and removed after 30 days. Until then an owner can keep it.</small></div><button className="ct-button ct-button-soft" type="button" disabled={Boolean(busy)} onClick={() => { setIssue(""); setNote(""); setClosing(true); }}>Close the page</button></div>
        : <form className="ct-confirm" aria-labelledby="close-page" onSubmit={event => { event.preventDefault(); void send("close", "/api/me/deletion", "POST", "The page is hidden and will be closed. Your team was told.", { confirm: "DELETE", ...(held ? { giveUpCredit: true } : {}) }); }}>
          <h3 id="close-page" ref={question} tabIndex={-1}>Close {name}’s page?</h3>
          <ul>
            <li>It is hidden at once, and your team is told. Nobody new can book; bookings you already have go on.</li>
            <li>After 30 days its posts, photos, services and followers are removed for good. Bookings still ahead then are cancelled and their fees refunded to your clients; visits that took place are not.</li>
            <li>Its plan ends then too. What you paid for it isn’t refunded. Payment records stay.</li>
            <li>Your organisation stays in AccessLobby and can start a new, empty page here. Your own profile stays as it is; the page doesn’t turn back into a profile.</li>
          </ul>
          {held && <label className="ct-check"><input type="checkbox" checked={givingUp} onChange={event => setGivingUp(event.target.checked)} disabled={Boolean(busy)} /> I give up the {amount} in this page’s wallet. It is not paid out.</label>}
          <p className="ct-field-note">Matlao asks you to confirm it’s you first.</p>
          <div className="ct-actions"><button className="ct-button ct-button-danger" type="submit" disabled={Boolean(busy) || (held !== null && !givingUp)}>{busy === "close" ? "Closing…" : "Close the page in 30 days"}</button><button className="ct-button ct-button-soft" type="button" disabled={Boolean(busy)} onClick={() => { setClosing(false); setGivingUp(false); setIssue(""); }}>Cancel</button></div>
        </form>)}
      {owner && <p className="ct-field-note">Want a copy of what the page holds first? <a className="ct-text-link" href="/api/me/export" download>Download its data</a></p>}
    </>}
    <p ref={result} tabIndex={-1} role="status" className="ct-field-note">{note}</p>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </section>;
}
