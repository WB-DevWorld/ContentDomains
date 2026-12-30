import Link from "next/link";
import type { ReactNode } from "react";
import { inForce, legalLayout, pageBlocks, parseLegal, type Block, type Inline, type LegalDocument } from "./legal-markdown";
import { legalSources, type LegalKey } from "./legal-sources";
import { TextLink } from "./WhenShop";
import { isShopPolicy, LegalLinks } from "./legal-links";

/**
 * Terms, privacy, community rules and help (M-069), and the shop, wallet and fraud policies
 * (M-152). The text comes from docs/legal/matlao through legal-sources.ts. A page says it is a
 * draft until its "In force from" row holds a date, which only the owner decides.
 */
const parsed = new Map<LegalKey, LegalDocument>();
export function legalDocument(key: LegalKey) {
  let doc = parsed.get(key);
  if (!doc) { doc = parseLegal(legalSources[key]); parsed.set(key, doc); }
  return doc;
}

function InlineText({ parts }: { parts: Inline[] }) {
  return <>{parts.map((part, index) => {
    if (part.kind === "strong") return <strong key={index} className={part.placeholder ? "ct-legal-placeholder" : undefined}>{part.text}</strong>;
    if (part.kind === "code") return <code key={index}>{part.text}</code>;
    if (part.kind === "link") return part.external
      ? <a key={index} href={part.href} target="_blank" rel="noopener noreferrer">{part.text}<span className="sf-sr"> (opens in a new tab)</span></a>
      : <TextLink key={index} href={part.href}>{part.text}</TextLink>;
    return <span key={index}>{part.text}</span>;
  })}</>;
}

function BlockView({ block }: { block: Block }): ReactNode {
  switch (block.kind) {
    case "heading": return block.level === 2 ? <h2 id={block.id}>{block.text}</h2> : <h3 id={block.id}>{block.text}</h3>;
    case "paragraph": return <p><InlineText parts={block.content} /></p>;
    case "list": {
      const items = block.items.map((item, index) => <li key={index}><InlineText parts={item} /></li>);
      return block.ordered ? <ol>{items}</ol> : <ul>{items}</ul>;
    }
    case "quote": return <div className="ct-legal-quote">{block.paragraphs.map((item, index) => <p key={index}><InlineText parts={item} /></p>)}</div>;
    case "table": {
      // Three columns or more do not fit a phone: there each row becomes a card, and every cell
      // carries its column's name. The roles keep it a table for screen readers either way.
      const wide = (block.head?.length ?? 0) > 2;
      const names = block.head?.map(cell => cell.map(part => part.text).join("")) ?? [];
      return <div className={"ct-legal-table" + (wide ? " is-wide" : "")}><table role="table">
        {block.head && <thead role="rowgroup"><tr role="row">{block.head.map((cell, index) => <th key={index} role="columnheader" scope="col"><InlineText parts={cell} /></th>)}</tr></thead>}
        <tbody role="rowgroup">{block.rows.map((row, index) => <tr key={index} role="row">{row.map((cell, column) => column === 0 && (!block.head || wide) ? <th key={column} role="rowheader" scope="row"><InlineText parts={cell} /></th> : <td key={column} role="cell">{wide && <span className="ct-legal-column" aria-hidden="true">{names[column]}</span>}<span><InlineText parts={cell} /></span></td>)}</tr>)}</tbody>
      </table></div>;
    }
  }
}

export function DraftNotice({ doc }: { doc: LegalDocument }) {
  return <aside className="ct-legal-draft" role="note" aria-label="Draft notice">
    <strong>Draft, not yet in force</strong>
    <p>This text is still being reviewed and does not apply yet. Parts marked “[OWNER TO CONFIRM]” are not decided.</p>
    <small>{[doc.version, doc.date].filter(Boolean).join(" · ")}</small>
  </aside>;
}

/** Help is a list of questions: the first section (how to reach us) stays open, the rest open when chosen. */
function HelpTopics({ blocks }: { blocks: Block[] }) {
  const topics: { heading: Extract<Block, { kind: "heading" }>; body: Block[] }[] = [];
  for (const block of blocks) {
    if (block.kind === "heading" && block.level === 2) topics.push({ heading: block, body: [] });
    else topics.at(-1)?.body.push(block);
  }
  const [contact, ...rest] = topics;
  return <div className="ct-legal-body">
    {contact && <section aria-labelledby={contact.heading.id}><BlockView block={contact.heading} />{contact.body.map((block, index) => <BlockView key={index} block={block} />)}</section>}
    <h2 id="topics">What do you need?</h2>
    {rest.map(({ heading, body }) => <details key={heading.id} className="ct-help-topic"><summary><h3 id={heading.id}>{heading.text}</h3></summary>{body.map((block, index) => <BlockView key={index} block={block} />)}</details>)}
  </div>;
}

export default function LegalPage({ page }: { page: LegalKey }) {
  const doc = legalDocument(page);
  const { lead, short, blocks } = legalLayout(pageBlocks(doc), inForce(doc));
  const sections = blocks.filter(block => block.kind === "heading" && block.level === 2);
  const help = page === "help";
  return <article className="ct-page ct-narrow ct-legal">
    <header className="ct-legal-heading">
      <span className="ct-eyebrow">{help ? "Help" : isShopPolicy(page) ? "Matlao Shop" : "Matlao policies"}</span>
      <h1>{doc.title}</h1>
    </header>
    {help && <aside className="ct-legal-contact" aria-label="Contact Matlao">
      <div><strong>Need us?</strong><p>The form is the fastest way to reach our team. You get a reference number, and members can follow the answer in Matlao.</p></div>
      <Link className="ct-button" href="/help/contact/">Contact Matlao</Link>
    </aside>}
    {!help && !inForce(doc) && <DraftNotice doc={doc} />}
    {lead.length > 0 && <div className="ct-legal-body ct-legal-lead">{lead.map((block, index) => <BlockView key={index} block={block} />)}</div>}
    {inForce(doc) && <p className="ct-legal-dates">In force from {doc.effective} · Version {doc.version}</p>}
    {short.length > 0 && <section className="ct-legal-short" aria-labelledby="in-short"><h2 id="in-short">In short</h2><div className="ct-legal-body">{short.map((block, index) => <BlockView key={index} block={block} />)}</div></section>}
    {!help && sections.length > 3 && <nav className="ct-legal-contents" aria-label="On this page"><strong>On this page</strong><ol>{sections.map(block => block.kind === "heading" && <li key={block.id}><a href={"#" + block.id}>{block.text}</a></li>)}</ol></nav>}
    {help ? <HelpTopics blocks={blocks.filter(block => block.kind !== "table")} /> : <div className="ct-legal-body">{blocks.map((block, index) => <BlockView key={index} block={block} />)}</div>}
    {help && !inForce(doc) && <p className="ct-legal-dates ct-help-version">{[doc.version, doc.date].filter(Boolean).join(" · ")}. We are still improving this page.</p>}
    <LegalLinks current={page} />
  </article>;
}
