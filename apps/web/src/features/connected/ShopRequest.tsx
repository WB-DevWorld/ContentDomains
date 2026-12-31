"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, errorText } from "./api";
import { SignupConsent } from "./legal-links";
import { signInPath, signupPath } from "./mode";
import { shopProductPath } from "./page-paths";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { useViewerKey } from "./use-viewer-key";
import { Loading, Problem } from "./Shell";
import { ShopBar, ShopToast } from "./ShopParts";
import type { Product } from "./shop-catalog";
import { productPath } from "./shop-helpers";
import { REQUEST_STATUS, dayWords, isWaiting, quantityIssue, readQuantity, requestLine, requestPath, type ShopRequest as Request } from "./shop-requests";

// /shop/request/ (M-182): asks the shop for something it doesn't have, or not enough of, and shows
// what became of earlier requests. From a product page the product is already filled in.
type About = { product: Product; selected?: string | null };

export default function ShopRequest() {
  const query = useSearchParams();
  // Another product or search word is another form.
  return <RequestFor key={useViewerKey() + "|" + query.toString()} productId={query.get("product") ?? ""} words={query.get("title") ?? ""} wanted={query.get("quantity") ?? ""} business={query.get("business") === "1"} />;
}
function RequestFor({ productId, words, wanted, business }: { business: boolean; productId: string; words: string; wanted: string }) {
  const { session, status } = useSession();
  const mine = useResource<{ requests: Request[] }>(session ? "/api/shop/requests" : null, viewerScope(session));
  const about = useResource<About>(session && productId ? shopProductPath(productId) : null, "shop");
  const [changed, setChanged] = useState<Request[] | null>(null);
  const [title, setTitle] = useState(words.slice(0, 200));
  const [quantity, setQuantity] = useState(wanted || (productId ? "" : "1"));
  const [forBusiness, setForBusiness] = useState(business);
  const [neededBy, setNeededBy] = useState("");
  const [area, setArea] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<ReactNode>("");
  const [sent, setSent] = useState<Request | null>(null);
  // A request sent before the list had arrived still stands on top of it.
  const requests = changed ?? (mine.data ? sent ? [sent, ...mine.data.requests.filter(item => item.id !== sent.id)] : mine.data.requests : null);
  const [message, setMessage] = useState("");
  const [today, setToday] = useState("");
  useEffect(() => { setToday(new Date().toISOString().slice(0, 10)); }, []);
  const howMany = useRef<HTMLInputElement>(null);
  const done = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (sent) done.current?.focus(); }, [sent]);

  const here = requestPath({ productId, title: words, quantity: readQuantity(wanted) ?? undefined, business });
  const product = about.data?.product;
  const version = product?.variations?.find(item => item.id === productId);
  const name = product ? product.title + (version ? " (" + Object.values(version.attributes).join(", ") + ")" : "") : "";
  // A product that has left the shop can still be described in words.
  const known = Boolean(productId) && !about.error;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !session) return;
    const count = readQuantity(quantity);
    if (count === null) {
      setIssue(quantityIssue(quantity) === "large" ? <>That is a very large number. <Link href="/help/contact/">Contact Matlao</Link> and we’ll arrange it with you.</> : "Enter a whole number, such as 10.");
      howMany.current?.focus();
      return;
    }
    setBusy(true); setIssue("");
    try {
      const { request } = await api<{ request: Request }>("/api/shop/requests", { method: "POST", csrfToken: session.csrfToken, body: { ...(known ? { productId } : { title }), quantity: count, forBusiness, neededBy: neededBy || null, area, details } });
      if (requests) setChanged([request, ...requests.filter(item => item.id !== request.id)]);
      else mine.reload();
      setSent(request);
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  async function remove(request: Request) {
    if (busy || !session) return;
    setBusy(true);
    try {
      setChanged((await api<{ requests: Request[] }>("/api/shop/requests/" + encodeURIComponent(request.id), { method: "DELETE", csrfToken: session.csrfToken })).requests);
      setMessage(isWaiting(request) ? "Request withdrawn." : "Removed from your list.");
      list.current?.focus({ preventScroll: true }); // The button that was used has gone with its row.
    } catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  }

  const form = () => {
    if (sent) return <section className="shp-request-sent" aria-labelledby="shp-sent-title">
      <h2 id="shp-sent-title" ref={done} tabIndex={-1}>The shop has your request</h2>
      <p>{sent.title}: {requestLine(sent)}. We’ll tell you in Matlao when you can buy it, or if the shop can’t get it. You haven’t ordered or paid for anything.</p>
      <Link className="ms-primary" href="/shop/">Back to the shop</Link>
      <Link className="shp-quiet" href="/shop/request/" onClick={() => { setSent(null); setTitle(""); setQuantity("1"); setDetails(""); setForBusiness(false); setNeededBy(""); setArea(""); }}>Ask for something else</Link>
    </section>;
    if (productId && about.loading && !about.data) return <Loading text="Opening the product…" />;
    return <form className="shp-request" onSubmit={event => void submit(event)}>
      {known
        ? <p className="shp-request-about">You’re asking for <strong><Link href={productPath(productId)}>{name}</Link></strong>. <Link href="/shop/request/">Ask for something else</Link></p>
        : <>{productId && <p className="ms-fine" role="status">{about.error} You can describe it here instead.</p>}
          <label className="ct-field">What are you looking for?
            <input required minLength={2} maxLength={200} value={title} onChange={event => setTitle(event.target.value)} aria-describedby="shp-what-note" autoComplete="off" />
            <span id="shp-what-note" className="ct-field-note">The brand, size and colour help the shop find the right one.</span>
          </label></>}
      <label className="ct-field">How many?
        <input ref={howMany} required inputMode="numeric" value={quantity} onChange={event => { setQuantity(event.target.value); setIssue(""); }} autoComplete="off" />
      </label>
      <label className="ct-check"><input type="checkbox" checked={forBusiness} onChange={event => setForBusiness(event.target.checked)} /><span>It’s for a business</span></label>
      <label className="ct-field"><span>Needed by <span className="ct-optional">Optional</span></span>
        <input type="date" min={today || undefined} value={neededBy} onChange={event => setNeededBy(event.target.value)} />
      </label>
      <label className="ct-field"><span>Your area <span className="ct-optional">Optional</span></span>
        <input maxLength={80} value={area} onChange={event => setArea(event.target.value)} placeholder="For example, Osu" />
      </label>
      <label className="ct-field"><span>Anything else the shop should know <span className="ct-optional">Optional</span></span>
        <textarea rows={3} maxLength={1000} value={details} onChange={event => setDetails(event.target.value)} aria-describedby="shp-more-note" />
        <span id="shp-more-note" className="ct-field-note">Shop staff see this with your name. The suppliers don’t.</span>
      </label>
      {issue && <p className="ct-error-text" role="alert">{issue}</p>}
      <button type="submit" className="ms-primary" disabled={busy}>{busy ? "Sending…" : "Ask the shop"}</button>
      <p className="ms-fine">Asking is free and isn’t an order. You decide when it’s in the shop.</p>
    </form>;
  };
  const body = () => {
    if (status === "loading") return <Loading text="Opening the form…" />;
    if (status === "error") return <Problem message="We couldn’t check that you’re signed in. Check your connection and try again." retry={() => location.reload()} />;
    if (!session) return <div className="shp-empty"><h2>Sign in to ask the shop</h2><p>That’s how we can tell you when it’s here. What you chose is kept.</p><a className="ms-primary" href={signInPath(here)}>Sign in</a><a className="shp-quiet" href={signupPath(here)}>Create an account</a><SignupConsent /></div>;
    return <>
      {form()}
      <section className="shp-requests" aria-labelledby="shp-requests-title">
        <h2 id="shp-requests-title" ref={list} tabIndex={-1}>Your requests</h2>
        {mine.error && !requests ? <Problem message={mine.error} retry={mine.reload} /> : !requests ? <Loading text="Opening your requests…" />
          : !requests.length ? <p className="ms-fine">What you ask for appears here, with the shop’s answer.</p>
          : <ul>{requests.map(request => <li key={request.id}>
            <p><strong>{request.productId ? <Link href={productPath(request.productId)}>{request.title}</Link> : request.title}</strong> <span data-status={request.status}>{REQUEST_STATUS[request.status]}</span></p>
            <p className="ms-fine">{requestLine(request)} · asked {dayWords(request.askedAt)}</p>
            {request.answer && <p>The shop says: {request.answer}</p>}
            <button type="button" className="ms-linkish" disabled={busy} aria-label={(isWaiting(request) ? "Withdraw the request for " : "Remove from your list: ") + request.title} onClick={() => void remove(request)}>{isWaiting(request) ? "Withdraw" : "Remove"}</button>
          </li>)}</ul>}
      </section>
    </>;
  };
  return <div className="ms-shop shp-shop">
    <ShopBar current="request" />
    <div className="ms-heading"><h1>Ask the shop to get it</h1></div>
    <p className="shp-request-intro">Can’t find something, or need more than the shop has? Say what you want. The shop adds up what people ask for and tries to get it.</p>
    {body()}
    <ShopToast message={message} onClose={() => setMessage("")}>{null}</ShopToast>
  </div>;
}
