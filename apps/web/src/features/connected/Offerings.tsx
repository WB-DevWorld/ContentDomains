"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { ModerationPanel } from "./Moderation";
import { ReportPost } from "./Discussion";
import type { Attachment, MediaItem, Offering, Page, Place, Post, Thread } from "./contracts";
import { postPath, safeMediaUrl, signInPath } from "./mode";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Empty, Loading, Problem } from "./Shell";
import { PlacePicker } from "./Studio";
import { ArchiveControl, OfferingReviews } from "./Reviews";

export default function ConnectedOfferings() { return <AccountRequired><OwnOfferings /></AccountRequired>; }

function OwnOfferings() {
  const { session } = useSession();
  const resource = useResource<Page<Offering>>("/api/offerings", session!.account.id);
  const [adding, setAdding] = useState(false);
  const [receipt, setReceipt] = useState("");
  const [editing, setEditing] = useState("");
  if (session!.account.managed) return <div className="ct-page ct-narrow"><div className="ct-empty"><h1>Curated accounts don’t sell products or services.</h1><p>They can post, comment, react and follow.</p></div></div>;
  return <div className="ct-page ct-narrow"><header className="ct-heading ct-type-listing"><div><span className="ct-eyebrow">On your account</span><h1>What would you like to offer?</h1><p>Keep your products and services here, then attach one to a post after it’s published.</p></div></header>
    {receipt && <p className="ct-success-text" role="status">{receipt}</p>}
    <p className="ct-field-note">Adding an offering does not create a feed post or list it in the official shop. People can send you an enquiry about an attached offering.</p>
    {session!.capabilities.publishing && <button className="ct-button" type="button" onClick={() => setAdding(value => !value)}>{adding ? "Close form" : "Add a product or service"}</button>}
    {adding && <OfferingForm onSaved={offering => { setReceipt(offering.name + " was added to your account."); setAdding(false); resource.reload(); }} />}
    <div className="ct-section-heading"><h2>Your offerings</h2><button className="ct-text-button" onClick={resource.reload} disabled={resource.loading}>Refresh</button></div>
    {resource.loading && !resource.data ? <Loading text="Opening your offerings…" /> : resource.error ? <Problem message={resource.error} retry={resource.reload} /> : !resource.data?.items.length ? <Empty title="Something worth sharing."><p>Add an illustrated product or a service available through your account.</p></Empty> : <div className="ct-offering-list">{resource.data.items.map(offering => <div key={offering.id}><OfferingCard offering={offering} />{editing === offering.id ? <OfferingForm existing={offering} onCancel={() => setEditing("")} onSaved={saved => { setReceipt(saved.name + " was updated."); setEditing(""); resource.reload(); }} /> : <>{offering.status !== "removed" && session!.capabilities.publishing && <p className="ct-field-note"><button type="button" className="ct-text-button" onClick={() => { setEditing(offering.id); setReceipt(""); }}>Edit details and photos</button></p>}<ArchiveControl offering={offering} onChanged={resource.reload} /></>}</div>)}</div>}
  </div>;
}

/** Adds an offering, or edits one (`existing`): kind and place stay as created. */
function OfferingForm({ onSaved, existing, onCancel }: { onSaved(offering: Offering): void; existing?: Offering; onCancel?(): void }) {
  const { session } = useSession();
  const library = useResource<Page<MediaItem>>("/api/media", session!.account.id);
  const [kind, setKind] = useState<"product" | "service">(existing?.kind ?? "product");
  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [place, setPlace] = useState<Place | null>(existing?.place ?? null);
  const [images, setImages] = useState<string[]>(existing?.media.filter(item => item.kind === "image").map(item => item.id) ?? []);
  const [videoId, setVideoId] = useState(existing?.media.find(item => item.kind === "video")?.id ?? "");
  const [permission, setPermission] = useState(Boolean(existing));
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const request = useRef<{ payload: string; id: string } | null>(null);
  const servicesAllowed = session!.account.plan !== "Free";
  const videoAllowed = ["Pro", "Max", "Ultra"].includes(session!.account.plan);
  const ready = (library.data?.items ?? []).filter(item => item.status === "ready");
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !name.trim() || !description.trim() || !place || !images.length || !permission) return;
    const value = { kind, name: name.trim(), description: description.trim(), placeId: place.id, imageIds: images, ...(kind === "service" ? { serviceAreaIds: [place.id] } : {}), ...(videoAllowed && videoId ? { videoId } : {}) };
    const payload = JSON.stringify(value);
    if (request.current?.payload !== payload) request.current = { payload, id: crypto.randomUUID() };
    setBusy(true); setIssue("");
    try {
      if (existing) {
        const edited = await api<{ offering: Offering }>("/api/offerings/" + encodeURIComponent(existing.id), { method: "PATCH", csrfToken: session!.csrfToken, body: { version: existing.version, name: value.name, description: value.description, imageIds: value.imageIds, ...(videoAllowed && videoId ? { videoId } : {}) } });
        onSaved(edited.offering); return;
      }
      const result = await api<{ offering: Offering }>("/api/offerings", { method: "POST", csrfToken: session!.csrfToken, body: { ...value, clientRequestId: request.current.id } });
      onSaved(result.offering);
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <form className="ct-form-section ct-offering-form" onSubmit={event => void save(event)}><fieldset className="ct-form-fields" disabled={busy}>
    {existing ? <p className="ct-field-note">{existing.kind === "service" ? "Service" : "Product"} in {existing.place.name}. To change the type or place, archive this one and add a new one.</p> : <label className="ct-field">What are you adding?<select value={kind} onChange={event => setKind(event.target.value as "product" | "service")}><option value="product">Product</option><option value="service" disabled={!servicesAllowed}>Service{!servicesAllowed ? " · Basic and above" : ""}</option></select></label>}
    <label className="ct-field">Name<input value={name} maxLength={160} onChange={event => setName(event.target.value)} required /></label><label className="ct-field">Description<textarea rows={5} value={description} maxLength={12000} onChange={event => setDescription(event.target.value)} required /></label>
    <h2 className="ct-small-heading">Choose at least one photo</h2><p className="ct-field-note">Use up to eight ready photos from <Link className="ct-text-link" href="/library/">your library</Link>. Photos added here become visible with the offering.</p>
    {library.loading && !library.data ? <Loading text="Opening your photos…" /> : library.error ? <Problem message={library.error} retry={library.reload} /> : <div className="ct-asset-choices">{ready.filter(item => item.kind === "image").map(item => <label className={"ct-asset-choice" + (images.includes(item.id) ? " selected" : "")} key={item.id}><input type="checkbox" checked={images.includes(item.id)} disabled={!images.includes(item.id) && images.length >= 8} onChange={event => setImages(previous => event.target.checked ? [...previous, item.id] : previous.filter(id => id !== item.id))} /><span>{item.fileName || "Photo"}</span></label>)}</div>}
    {videoAllowed && <label className="ct-field">Video <span className="ct-optional">Optional</span><select value={videoId} onChange={event => setVideoId(event.target.value)}><option value="">No video</option>{ready.filter(item => item.kind === "video").map(item => <option key={item.id} value={item.id}>{item.fileName || "Video"}</option>)}</select></label>}
    {!existing && <><h2 className="ct-small-heading">{kind === "service" ? "Where this service is available" : "Where this product is offered"}</h2><PlacePicker value={place} onChange={setPlace} /></>}
    <label className="ct-check"><input type="checkbox" checked={permission} onChange={event => setPermission(event.target.checked)} required /><span>I have permission to publish these photos and any selected video with this offering.</span></label>{issue && <Problem message={issue} />}<button className="ct-button" type="submit" disabled={busy || !name.trim() || !description.trim() || !place || !images.length || !permission}>{existing ? (busy ? "Saving changes…" : "Save changes") : busy ? "Adding your offering…" : "Add to my account"}</button>{onCancel && <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={onCancel}>Cancel</button>}
  </fieldset></form>;
}

export function PostOfferings({ post, linkKey }: { post: Post; linkKey?: string }) {
  const { session } = useSession();
  const attachments = useResource<Page<Attachment>>("/api/posts/" + encodeURIComponent(post.id) + "/attachments" + (linkKey ? "?key=" + encodeURIComponent(linkKey) : ""), session?.account.id ?? "guest");
  const owner = session?.account.id === post.accountId;
  return <section className="ct-post-offerings" id="services">{owner && <OwnAttachment postId={post.id} current={attachments.data?.items.find(item => item.kind === "own")} onChanged={attachments.reload} />}
    {attachments.error ? <Problem message={attachments.error} retry={attachments.reload} /> : Boolean(attachments.data?.items.length) && <><h2>Products & services</h2><div className="ct-attached-offerings">{attachments.data!.items.map(attachment => <div key={attachment.id} className={attachment.pinned ? "ct-pinned-offering" : ""}>{attachment.kind === "third_party_service" && <p className="ct-field-note">A service offered by another account. The post remains credited to {post.author.displayName}.</p>}<OfferingCard offering={attachment.offering} postId={post.id} />{attachment.kind === "third_party_service" && <ReportPost postId={post.id} attachmentId={attachment.id} label="Report this service" />}</div>)}</div></>}
  </section>;
}

function OwnAttachment({ postId, current, onChanged }: { postId: string; current?: Attachment; onChanged(): void }) {
  const { session } = useSession();
  const [open, setOpen] = useState(false);
  const resource = useResource<Page<Offering>>(open ? "/api/offerings" : null, session!.account.id);
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  async function change(remove = false) {
    if (busy || (!remove && !selected)) return;
    setBusy(true); setIssue(""); setReceipt("");
    try {
      if (remove) await api("/api/posts/" + encodeURIComponent(postId) + "/attachment", { method: "DELETE", csrfToken: session!.csrfToken });
      else await api("/api/posts/" + encodeURIComponent(postId) + "/attachment", { method: "POST", csrfToken: session!.csrfToken, body: { offeringId: selected } });
      setReceipt(remove ? "The offering was removed from this post. It remains in your account." : "Your offering is attached to this post."); onChanged(); setOpen(false);
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const eligible = (resource.data?.items ?? []).filter(item => item.status === "active" && (item.kind === "product" || session!.account.plan !== "Free"));
  return <div className="ct-monetize"><button className="ct-button ct-button-soft" type="button" onClick={() => setOpen(value => !value)}>{open ? "Close Monetize" : current ? "Manage attached offering" : "Monetize"}</button>
    {open && <div className="ct-monetize-panel"><h3>Attach one of your offerings</h3><p className="ct-field-note">Choose one product or service you own. Free accounts can attach a product; Basic and above can also attach a service.</p>{resource.loading && !resource.data ? <Loading text="Opening your offerings…" /> : resource.error ? <Problem message={resource.error} retry={resource.reload} /> : eligible.length ? <><label className="ct-field">Your offering<select value={selected} onChange={event => setSelected(event.target.value)}><option value="">Choose a product or service</option>{eligible.map(item => <option value={item.id} key={item.id}>{item.name} · {item.kind}</option>)}</select></label><button type="button" className="ct-button" disabled={busy || !selected} onClick={() => void change()}>{busy ? "Saving…" : "Attach to this post"}</button></> : <p className="ct-muted">Add a product or eligible service to your account first.</p>}<p><Link className="ct-text-link" href="/offerings/">Add or view your products & services ↗</Link></p>{current && <button type="button" className="ct-text-button" disabled={busy} onClick={() => void change(true)}>Remove current attachment</button>}</div>}
    {issue && <Problem message={issue} />}{receipt && <p className="ct-success-text" role="status">{receipt}</p>}
  </div>;
}

function OfferingCard({ offering, postId }: { offering: Offering; postId?: string }) {
  const image = offering.media.find(item => item.kind === "image");
  const source = safeMediaUrl(image?.url);
  return <article className="ct-offering-card">{source && <img src={source} alt={offering.name} loading="lazy" />}<div className="ct-offering-copy"><span className="ct-eyebrow">{offering.kind === "service" ? "Service available" : "Product"}</span><h3>{offering.name}</h3><p className="ct-offering-provider">Offered by {offering.owner.displayName} · {offering.place.name}</p><p className="ct-preserve-text">{offering.description}</p>{offering.kind === "service" && offering.serviceAreas.length > 0 && <p className="ct-field-note">Available in {offering.serviceAreas.map(place => place.name).join(", ")}</p>}{postId && <EnquiryButton offering={offering} postId={postId} />}<OfferingReviews offeringId={offering.id} sellerId={offering.accountId} /><ModerationPanel kind="offering" id={offering.id} /></div></article>;
}

function EnquiryButton({ offering, postId }: { offering: Offering; postId: string }) {
  const { session } = useSession();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const request = useRef<{ payload: string; id: string } | null>(null);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!session || !message.trim() || busy) return;
    const value = { offeringId: offering.id, postId, message: message.trim() };
    const payload = JSON.stringify(value);
    if (request.current?.payload !== payload) request.current = { payload, id: crypto.randomUUID() };
    setBusy(true); setIssue("");
    try {
      const result = await api<{ enquiry: Thread }>("/api/enquiries", { method: "POST", csrfToken: session.csrfToken, body: { ...value, clientRequestId: request.current.id } });
      dialog.current?.close(); router.push("/activity/?thread=" + encodeURIComponent(result.enquiry.id));
    } catch (error) { setIssue(errorText(error)); setBusy(false); }
  }
  if (session?.account.id === offering.accountId) return <span className="ct-field-note">Your offering</span>;
  if (!session) return <a className="ct-button ct-button-soft" href={signInPath(postPath(postId))}>Sign in to send an enquiry</a>;
  if (session.account.managed) return <span className="ct-field-note">Curated accounts don’t send enquiries.</span>;
  if (!session.capabilities.enquiries) return <span className="ct-field-note">Enquiries are temporarily unavailable.</span>;
  return <><button className="ct-button ct-button-soft" type="button" onClick={() => dialog.current?.showModal()}>Send enquiry</button><dialog ref={dialog} className="ct-dialog" aria-labelledby={headingId} onCancel={event => { if (busy) event.preventDefault(); }}><form onSubmit={event => void send(event)}><h2 id={headingId}>Ask about {offering.name}</h2><p>Your enquiry goes to {offering.owner.displayName}. You can return to Activity for their reply.</p><label className="ct-field">Your message<textarea rows={5} value={message} onChange={event => setMessage(event.target.value)} maxLength={5000} required disabled={busy} /></label>{issue && <Problem message={issue} />}<div className="ct-actions"><button className="ct-button" disabled={busy || !message.trim()} type="submit">{busy ? "Sending enquiry…" : "Send enquiry"}</button><button className="ct-button ct-button-soft" disabled={busy} type="button" onClick={() => dialog.current?.close()}>Cancel</button></div></form></dialog></>;
}
