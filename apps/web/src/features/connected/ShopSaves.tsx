"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { api, errorText } from "./api";
import { signInPath } from "./mode";
import { signInFor } from "./pending-action";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { useOwned } from "./use-owned";
import { Loading, Problem } from "./Shell";
import type { Bag, Product } from "./Shop";
import { ShopBar, ShopCard, ShopToast, useGuestBag, useGuestBagMove } from "./ShopParts";
import { noticesOf, removedMessage, savedMessage, savePath, waitingMessage, withNotices, type SaveNotices, type SavesAnswer } from "./shop-saves";

type Answer = SavesAnswer<Product>;
export type ShopSaves = ReturnType<typeof useShopSaves>;

/** One read of the member's saved products for a whole page, shared by every save button on it. */
export function useShopSaves(say: (message: string) => void, wanted = true) {
  const { session, status } = useSession();
  const scope = viewerScope(session);
  const resource = useResource<Answer>(session && wanted ? "/api/shop/saves" : null, scope);
  const [answer, setAnswer, mine] = useOwned<Answer>(scope, resource.data);
  const [working, setWorking] = useState<string | null>(null);
  const busy = working === scope;
  // Something saved elsewhere on the page, after a visitor signed in.
  const { reload } = resource;
  useEffect(() => { window.addEventListener("matlao:shop-saves", reload); return () => window.removeEventListener("matlao:shop-saves", reload); }, [reload]);

  /** Every change answers with the whole list, so one runs at a time and the last answer is the truth. An answer for a viewer who has since left is dropped. */
  async function write(id: string, method: "PUT" | "DELETE", body: Partial<SaveNotices> | undefined, message: string) {
    if (!session || busy) return false;
    const before = answer;
    setWorking(scope);
    if (answer && body) setAnswer(withNotices(answer, id, body));
    try {
      setAnswer(await api<Answer>(savePath(id), { method, csrfToken: session.csrfToken, ...(method === "PUT" ? { body: body ?? {} } : {}) }));
      if (!mine()) return false;
      if (message) say(message);
      return true;
    } catch (error) { setAnswer(before); if (mine()) say(errorText(error)); return false; }
    finally { setWorking(current => current === scope ? null : current); }
  }
  /** Asks a visitor to sign in first. A session that could not be checked is not a visitor. */
  function visitor(kind: "product" | "restock", product: Pick<Product, "id" | "title">) {
    if (session) return false;
    if (status === "guest" || status === "expired") signInFor({ kind, id: product.id, label: product.title });
    else say("We couldn’t check that you’re signed in. Check your connection and try again.");
    return true;
  }
  return {
    answer, error: resource.error, reload, busy,
    /** Until the list is known a button would guess, so it waits. A list that failed to load still lets people save. */
    ready: status !== "loading" && (!session || Boolean(answer) || Boolean(resource.error)),
    has: (id: string) => answer?.ids.includes(id) ?? false,
    notices: (id: string) => noticesOf(answer, id),
    toggle(product: Pick<Product, "id" | "title">) {
      if (visitor("product", product)) return;
      if (answer?.ids.includes(product.id)) void write(product.id, "DELETE", undefined, removedMessage(product.title));
      else void write(product.id, "PUT", undefined, savedMessage(product.title));
    },
    /** From a sold-out product: saves it and asks for one notice when it returns. */
    waitFor(product: Pick<Product, "id" | "title">) {
      if (visitor("restock", product)) return;
      void write(product.id, "PUT", { notifyStock: true }, waitingMessage(product.title));
    },
    setNotices: (id: string, notices: Partial<SaveNotices>) => write(id, "PUT", notices, ""),
    remove: (id: string) => write(id, "DELETE", undefined, ""),
    restore: (id: string, notices: SaveNotices) => write(id, "PUT", notices, ""),
  };
}

/** Saves a product for later: the bookmark over a card's photo, or a button with a word on the product page. While a change is sent it is aria-disabled, not disabled, so keyboard focus stays on it. */
export function SaveProduct({ product, saves, word = false }: { product: Pick<Product, "id" | "title">; saves: ShopSaves; word?: boolean }) {
  const saved = saves.has(product.id);
  return <button type="button" className={word ? "ms-share shp-save-word" : "shp-save"} aria-pressed={saved} aria-label={word ? undefined : "Save " + product.title} disabled={!saves.ready} aria-disabled={saves.busy || undefined} onClick={() => saves.toggle(product)}>
    <Icon name="saved" size={word ? 18 : 20} />{word && (saved ? "Saved" : "Save")}
  </button>;
}

/** On a sold-out product: one tap to hear when it returns, and one to stop. */
export function BackInStock({ product, saves }: { product: Pick<Product, "id" | "title">; saves: ShopSaves }) {
  const waiting = saves.notices(product.id).notifyStock;
  // One button throughout, so keyboard focus stays on it when its words change.
  return <div className="shp-waiting">{waiting && <span>We’ll tell you in Matlao when it’s back.</span>}
    <button type="button" className={waiting ? "ms-linkish" : "ms-primary shp-notify"} disabled={!saves.ready} aria-disabled={saves.busy || undefined} onClick={() => waiting ? void saves.setNotices(product.id, { notifyStock: false }) : saves.waitFor(product)}>{waiting ? "Stop" : "Tell me when it’s back"}</button>
  </div>;
}

/** /shop/saved/: what the member saved, whether it can be bought now, and which notices they want. */
export default function ShopSaved() {
  const { session, status } = useSession();
  const [message, setMessage] = useState("");
  const [removed, setRemoved] = useState<{ id: string; title: string; notices: SaveNotices } | null>(null);
  const say = (text: string) => { setRemoved(null); setMessage(text); };
  const saves = useShopSaves(say);
  const scope = viewerScope(session);
  const bagResource = useResource<Bag>(session ? "/api/shop/bag" : null, scope);
  const [bag, setBag, mine] = useOwned<Bag>(scope, bagResource.data);
  // A message or an Undo about one account's products goes when the account does.
  useEffect(() => { setMessage(""); setRemoved(null); }, [scope]);
  const guestLines = useGuestBag();
  useGuestBagMove(bag, text => { say(text); bagResource.reload(); });
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);
  useEffect(() => { setNow(Date.now()); }, []);
  const heading = useRef<HTMLHeadingElement>(null);
  const lines = bag?.lines ?? [];
  const inBag = (id: string) => lines.find(line => line.productId === id)?.quantity ?? 0;
  const count = (session ? lines : guestLines).reduce((sum, line) => sum + line.quantity, 0);

  async function add(product: Product) {
    if (busy || !session) return;
    setBusy(true); say("");
    try {
      setBag(await api<Bag>("/api/shop/bag/" + encodeURIComponent(product.id), { method: "PUT", csrfToken: session.csrfToken, body: { quantity: inBag(product.id) + 1 } }));
      if (mine()) say(`${product.title} is in your bag.`);
    } catch (error) { if (mine()) say(errorText(error)); }
    finally { setBusy(false); }
  }
  async function remove(product: Product) {
    const notices = saves.notices(product.id);
    if (!await saves.remove(product.id)) return;
    setMessage(removedMessage(product.title));
    setRemoved({ id: product.id, title: product.title, notices });
    heading.current?.focus({ preventScroll: true }); // The button that was used has gone with its card.
  }
  const { answer } = saves;
  // On this page the bookmark removes the card, so it offers Undo.
  const cardSaves: ShopSaves = { ...saves, toggle: product => { const found = answer?.products.find(item => item.id === product.id); if (found) void remove(found); } };
  const body = () => {
    if (status === "loading") return <Loading text="Opening your saved products…" />;
    if (status === "error") return <Problem message="We couldn’t check that you’re signed in. Check your connection and try again." retry={() => location.reload()} />;
    if (!session) return <div className="shp-empty"><h2>Sign in to see what you saved</h2><p>Products you save are kept in your account, on every device you use.</p><a className="ms-primary" href={signInPath("/shop/saved/")}>Sign in</a><Link href="/shop/">Browse the shop</Link></div>;
    if (saves.error && !answer) return <Problem message={saves.error} retry={saves.reload} />;
    if (!answer) return <Loading text="Opening your saved products…" />;
    if (!answer.reachable && answer.ids.length) return <Problem message={`The shop can’t be reached just now. ${answer.ids.length === 1 ? "Your saved product is" : `Your ${answer.ids.length} saved products are`} safe.`} retry={saves.reload} />;
    if (!answer.products.length) return <div className="shp-empty"><Icon name="saved" size={30} /><h2>No saved products to show</h2><p>Tap the bookmark on a product to keep it here, and ask to hear when it’s back in stock or its price drops. If something you saved is missing, its shop may be closed for a moment or may have stopped offering it.</p><Link className="ms-primary" href="/shop/">Browse the shop</Link></div>;
    return <ul className="ms-products shp-products shp-saved">{answer.products.map((product, index) => {
      const notices = saves.notices(product.id);
      return <li key={product.id}>
        <ShopCard product={product} inBag={inBag(product.id)} busy={busy} onAdd={item => void add(item)} eager={index < 4} now={now} saves={cardSaves} />
        <fieldset><legend>Tell me about<span className="ms-sr"> {product.title}</span></legend>
          <label><input type="checkbox" checked={notices.notifyStock} aria-disabled={saves.busy || undefined} onChange={event => void saves.setNotices(product.id, { notifyStock: event.target.checked })} />Back in stock</label>
          <label><input type="checkbox" checked={notices.notifyPrice} aria-disabled={saves.busy || undefined} onChange={event => void saves.setNotices(product.id, { notifyPrice: event.target.checked })} />Price drops</label>
        </fieldset>
      </li>;
    })}</ul>;
  };
  return <div className="ms-shop shp-shop">
    <ShopBar current="saved" count={count} />
    <div className="ms-heading"><h1 ref={heading} tabIndex={-1}>Saved products</h1>{Boolean(answer?.products.length) && <small>{answer!.products.length} {answer!.products.length === 1 ? "product" : "products"}</small>}</div>
    {body()}
    {Boolean(answer?.products.length) && <p className="ms-fine">Notices appear in your Matlao notifications, at most one a day for each product. Looking for posts? They’re in <Link href="/saved/">Saved posts</Link>.</p>}
    <ShopToast message={message} onClose={() => say("")}>{removed
      ? <button type="button" className="shp-toast-action" aria-disabled={saves.busy || undefined} onClick={async () => { const back = removed; if (await saves.restore(back.id, back.notices)) { say(""); heading.current?.focus({ preventScroll: true }); } }}>Undo</button>
      : message.includes("in your bag.") ? <Link href="/shop/bag/">View bag</Link> : null}</ShopToast>
  </div>;
}
