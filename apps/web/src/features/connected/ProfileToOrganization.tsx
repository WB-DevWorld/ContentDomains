"use client";
import { useEffect, useRef, useState } from "react";
import { api, ApiError, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";

type Preview = { possible: boolean; reason: string | null; organization: string;
  page: { name: string; handle: string | null; posts: number; offers: number; followers: number; reviews: number };
  personal: { name: string; reviewsWritten: number } };
const some = (count: number, one: string, many: string) => `${count.toLocaleString("en-GB")} ${count === 1 ? one : many}`;

/** Only what there is: a new profile has no list of zeros. */
function kept(page: Preview["page"]) {
  const parts = [page.handle ? `the address @${page.handle}` : "the address", page.posts && some(page.posts, "post", "posts"), page.offers && some(page.offers, "product or service", "products and services"),
    page.followers && some(page.followers, "follower", "followers"), page.reviews && some(page.reviews, "review", "reviews")].filter(Boolean);
  const text = new Intl.ListFormat("en-GB").format(parts as string[]);
  return text[0].toUpperCase() + text.slice(1);
}

/** What stays with the page and what goes with the person, read before the profile is handed over (M-241). */
export function ProfileToOrganization({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const { session } = useSession();
  const path = `/api/auth/organizations/${id}/profile`;
  const preview = useResource<Preview>(path, session?.user.id ?? "public");
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const data = preview.data;
  const personalName = typed ?? data?.personal.name ?? "";
  async function hand() {
    if (!session || busy || !data?.possible) return;
    setBusy(true); setIssue("");
    try {
      await api(path, { method: "POST", csrfToken: session.csrfToken, body: { personalName: personalName.trim() } });
      location.replace("/account/");
    } catch (error) {
      if (!(error instanceof ApiError && error.code === "identity_not_confirmed")) setIssue(errorText(error));
      setBusy(false);
    }
  }
  const leave = <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={onClose}>{data?.possible ? "Cancel" : "Close"}</button>;
  return <section aria-labelledby={"hand-over-" + id}>
    <h3 id={"hand-over-" + id} ref={heading} tabIndex={-1}>Make your profile the page of {name}</h3>
    {preview.error ? <><p className="ct-error-text" role="alert">{preview.error} <button type="button" className="ct-text-button" onClick={preview.reload}>Try again</button></p>{leave}</>
      : !data ? <p className="ct-muted">Reading your profile…</p>
      : !data.possible ? <><p role="status">{data.reason}</p>{leave}</>
      : <form onSubmit={event => { event.preventDefault(); void hand(); }}>
        <p><strong>Stays with the page</strong></p>
        <ul>
          <li>{kept(data.page)}.</li>
          <li>Your library, drafts and private posts, and the enquiries and bookings you received.</li>
          <li>Your plan, wallet, payments, payout details and promotions, and the billing name and WhatsApp number you saved.</li>
          <li>The comments you wrote, whom you follow, and whom you blocked. The people you blocked stay blocked for you too.</li>
        </ul>
        <p><strong>Everybody you let into the organisation can see what stays, also what is private.</strong></p>
        <p><strong>Goes with you to a new, empty personal profile</strong></p>
        <ul>
          <li>What you liked, saved, bought and booked, the enquiries you sent, your contacts and your messages to Matlao.</li>
          {data.personal.reviewsWritten > 0 && <li>{some(data.personal.reviewsWritten, "review you wrote. It shows", "reviews you wrote. They show")} the name below from now on.</li>}
        </ul>
        {data.page.name !== data.organization && <p>The page will be called <strong>{data.organization}</strong>, as in AccessLobby, and no longer {data.page.name}.</p>}
        <label className="ct-field">Your name on your new personal profile<input value={personalName} required minLength={2} maxLength={60} disabled={busy} onChange={event => { setTyped(event.target.value); setIssue(""); }} /></label>
        <p className="ct-field-note">You can’t undo this yourself. Later, an owner can hide or close the page under Account.</p>
        <div className="ct-inline-form"><button type="submit" className="ct-button" disabled={busy || personalName.trim().length < 2}>{busy ? "Handing over…" : "Hand over my profile"}</button>{leave}</div>
        {issue && <p className="ct-error-text" role="alert">{issue}</p>}
      </form>}
  </section>;
}
