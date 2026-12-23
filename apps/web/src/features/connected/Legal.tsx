import Link from "next/link";
import type { ReactNode } from "react";
import { inForce, pageBlocks, parseLegal, type Block, type Inline, type LegalDocument } from "./legal-markdown";
import { legalSources, type LegalKey } from "./legal-sources";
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
      : <Link key={index} href={part.href}>{part.text}</Link>;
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
    case "table": return <div className="ct-legal-table"><table>
      {block.head && <thead><tr>{block.head.map((cell, index) => <th key={index} scope="col"><InlineText parts={cell} /></th>)}</tr></thead>}
      <tbody>{block.rows.map((row, index) => <tr key={index}>{row.map((cell, column) => column === 0 && !block.head ? <th key={column} scope="row"><InlineText parts={cell} /></th> : <td key={column}><InlineText parts={cell} /></td>)}</tr>)}</tbody>
    </table></div>;
  }
}

export function DraftNotice({ doc }: { doc: LegalDocument }) {
  return <aside className="ct-legal-draft" role="note" aria-label="Draft notice">
    <strong>Draft, not yet in force</strong>
    <p>This text is still being reviewed and does not apply yet. Parts marked “[OWNER TO CONFIRM]” are not decided.</p>
    <small>{[doc.version, doc.date].filter(Boolean).join(" · ")}</small>
  </aside>;
}

export default function LegalPage({ page }: { page: LegalKey }) {
  const doc = legalDocument(page);
  const blocks = pageBlocks(doc);
  const sections = blocks.filter(block => block.kind === "heading" && block.level === 2);
  return <article className="ct-page ct-narrow ct-legal">
    <header className="ct-legal-heading">
      <span className="ct-eyebrow">{page === "help" ? "Help" : isShopPolicy(page) ? "Matlao Shop" : "Matlao policies"}</span>
      <h1>{doc.title}</h1>
    </header>
    {page === "help" && <aside className="ct-legal-contact" aria-label="Contact Matlao">
      <div><strong>Need us?</strong><p>The contact form is the fastest way to reach our team. You get a reference number and can follow the answer in Matlao.</p></div>
      <Link className="ct-button" href="/help/contact/">Contact Matlao</Link>
    </aside>}
    {!inForce(doc) && <DraftNotice doc={doc} />}
    {sections.length > 3 && <nav className="ct-legal-contents" aria-label="On this page"><strong>On this page</strong><ol>{sections.map(block => block.kind === "heading" && <li key={block.id}><a href={"#" + block.id}>{block.text.replace(/^\d+\.\s*/, "")}</a></li>)}</ol></nav>}
    <div className="ct-legal-body">{blocks.map((block, index) => <BlockView key={index} block={block} />)}</div>
    <LegalLinks current={page} />
  </article>;
}
