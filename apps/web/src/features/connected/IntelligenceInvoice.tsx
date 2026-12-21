"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AccountRequired, useSession } from "./session";
import { useResource } from "./resource";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { intelDate, intelMoney, intelStatus } from "./Intelligence";
import "./intelligence.css";

// A Data & Intelligence invoice (M-135), printable. The account's members and Matlao admins
// can open it. The seller block is the one that stood when the invoice was made.
type Invoice = {
  id: string; number: string; name: string; months: number; amount: number; currency: string; periodStart: string; periodEnd: string;
  status: string; simulated: boolean; paymentMethod: string | null; createdAt: string; paidAt: string | null; reference: string | null;
  billTo: { name: string; organisation: string; address: string; taxId: string; email: string };
  issuer: { name: string; address: string; email: string; taxId: string; footer: string };
  lines: { description: string; amount: number }[]; total: number; taxNote: string;
};

export default function IntelligenceInvoice() {
  return <AccountRequired><InvoiceContent /></AccountRequired>;
}

function InvoiceContent() {
  const { session } = useSession();
  const [id, setId] = useState<string | null>(null);
  useEffect(() => { setId(new URLSearchParams(window.location.search).get("id")); }, []);
  const view = useResource<Invoice>(session && id ? `/api/intelligence/invoices/${encodeURIComponent(id)}` : null, viewerScope(session));
  if (id === null) return <div className="ct-page"><Loading text="Opening the invoice…" /></div>;
  if (!id) return <div className="ct-page"><Problem message="No invoice was named." /></div>;
  if (view.error) return <div className="ct-page"><Problem message={view.error} retry={view.reload} /></div>;
  if (!view.data) return <div className="ct-page"><Loading text="Opening the invoice…" /></div>;
  const invoice = view.data;
  const paid = invoice.status === "paid";
  return <div className="ct-page di-invoice-page">
    <nav className="di-invoice-tools" aria-label="Invoice">
      <Link className="ct-text-link" href="/intelligence/">Back to Data & Intelligence</Link>
      <button type="button" className="ct-button ct-button-soft" onClick={() => window.print()}>Print or save as PDF</button>
    </nav>
    <article className="di-invoice" aria-labelledby="di-invoice-title">
      <header className="di-invoice-head">
        <div>
          <strong className="di-invoice-seller">{invoice.issuer.name}</strong>
          {invoice.issuer.address && <span>{invoice.issuer.address}</span>}
          {invoice.issuer.email && <span>{invoice.issuer.email}</span>}
          {invoice.issuer.taxId && <span>TIN {invoice.issuer.taxId}</span>}
        </div>
        <div className="di-invoice-meta">
          <h1 id="di-invoice-title">{paid ? "Invoice and receipt" : "Invoice"}</h1>
          <dl>
            <div><dt>Number</dt><dd>{invoice.number}</dd></div>
            <div><dt>Issued</dt><dd>{intelDate(invoice.createdAt)}</dd></div>
            <div><dt>Status</dt><dd>{intelStatus(invoice.status)}{invoice.simulated ? " (simulated on staging, no money moved)" : ""}</dd></div>
            {invoice.paidAt && paid && <div><dt>Paid</dt><dd>{intelDate(invoice.paidAt)}{invoice.paymentMethod ? `, ${invoice.paymentMethod}` : ""}</dd></div>}
          </dl>
        </div>
      </header>
      <section className="di-invoice-to" aria-label="Billed to">
        <h2>Billed to</h2>
        <p>{invoice.billTo.name}{invoice.billTo.organisation && <><br />{invoice.billTo.organisation}</>}{invoice.billTo.address && <><br />{invoice.billTo.address}</>}{invoice.billTo.taxId && <><br />Tax number {invoice.billTo.taxId}</>}<br />{invoice.billTo.email}</p>
      </section>
      <table className="di-invoice-lines">
        <thead><tr><th scope="col">Description</th><th scope="col">Amount</th></tr></thead>
        <tbody>{invoice.lines.map(line => <tr key={line.description}><td>{line.description}</td><td>{intelMoney(invoice.currency, line.amount)}</td></tr>)}</tbody>
        <tfoot><tr><th scope="row">Total{paid ? " paid" : " due"}</th><td>{intelMoney(invoice.currency, invoice.total)}</td></tr></tfoot>
      </table>
      <p className="di-invoice-note">{invoice.taxNote}</p>
      {invoice.reference && <p className="di-invoice-note">Payment reference {invoice.reference}</p>}
      {invoice.issuer.footer && <footer className="di-invoice-note">{invoice.issuer.footer}</footer>}
    </article>
  </div>;
}
