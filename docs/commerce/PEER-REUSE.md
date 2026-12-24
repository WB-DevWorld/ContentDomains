# Peer applications and code donors for Matlao commerce

**13 December 2026.** What each peer (brief §17.1) and donor (§17.2) can actually give Matlao's commerce today, and the boundary Matlao keeps. No code was imported. Evidence: a read-only GitHub search of the `WB-DevWorld` organisation on 13 December 2026 (14 repositories) and the owner's reuse register of 7 December (project folder, `Peers-Apps-GitHub-Reuse-Register-2026-12-07.md`, inspected commits listed there). This session could not read other repositories' READMEs (the GitHub connection is limited to ContentDomains), so maturity below comes from the register, repository metadata and Matlao's own docs. Related: [commerce audit](COMMERCE-AUDIT.md), [architecture](../archive/ARCHITECTURE-2026-12-09.md#evolution-into-peer-capabilities).

## Peers (brief §17.1)

None of the peers below except AccessLobby has a repository in `WB-DevWorld`. They are design directions in the project documents (for example "CommerceEngine Backend Connection.md"), not services Matlao can call.

| Peer | Available now | Matlao's interim owner | Boundary Matlao keeps |
| --- | --- | --- | --- |
| AccessLobby | Repository (public, pushed 13 Dec); Matlao's production identity authority (AGENTS.md) | — | `apps/api/src/auth`: AccessLobby authenticates; Matlao authorises every resource. |
| CommerceEngine | No repository | WooCommerce (catalogue, prices, orders) + `shop.service.ts` (bag, stages) | `WooClient` and the `Product`/`Purchasable` types; shop order ids are Matlao UUIDs, WooCommerce ids are references. |
| Ecosystem Shop / Marketplace | No repository | Same; member offerings are listings with enquiries, not checkout | Member offerings never enter the official bag (M-057). |
| AIM PIM | No repository; `cetech_pim` (private, Frappe/ERPNext) is the nearest donor | WooCommerce product data | Product fields are read as plain text from WooCommerce; Matlao invents nothing (M-075). |
| MoneyMove | No repository | WooCommerce gateways (Paystack/manual MoMo) | Payment truth is a WooCommerce order read back (M-052); Matlao stores only paid-at, amount, currency. |
| LedgerMesh / accounting | No repository; `cetech-erp` (ERPNext) is a donor candidate | None: Admin › Revenue is a report, not a ledger | Revenue CSV export (M-079) is the hand-off. |
| HubLoft, Invordex | No repository | WooCommerce stock | No reservation in Matlao ([ORDER-LIFECYCLE.md](ORDER-LIFECYCLE.md#stock)). |
| Alcide (delivery) | No repository | Staff-operated quotes and dispatch | `issue-quote`, `dispatch`, `collected` steps; no courier API claimed. |
| Suproma | No repository | Not in scope | — |
| DonLoft | No repository; decision file in project folder (DonLoft-Matlao-Media-Decision-2026-12-08) | Matlao media service on B2 | `media.ts` storage port (ARCHITECTURE.md). |
| ServicePilot | No repository | Enquiries (no bookings) | Enquiry ids; Promote's enquiry outcome. |
| MarketSales | No repository | Promote campaigns (M-058) | Campaign ledger stays Matlao's until a CRM consumer exists. |
| Let's Roll, CommsMesh | No repository | Matlao notifications and web push (M-061, M-062) | `notifications` table, `event_key` idempotency. |
| WorkflowMesh | No repository | Worker loop (`worker.ts`) with 5-minute commerce tick | Idempotent, state-read-back steps; replaceable. |
| MindMesh | No repository | AI enrichment adapters | Not used for commerce. |
| ResearchFlow | No repository | Ranking/keyword research tools (staff) | Not used for commerce. |
| SearchMesh | No repository | In-process search (`discoverProducts`, Explore) | — |
| POII | Repository (public) | — | Donor only (below). |
| ZeroTrust Verify | No repository | — | Not needed for commerce yet. |
| Chameleon | No repository | v10 prototype and Matlao design docs | — |

## Donors (brief §17.2)

| Repository (visibility, last push) | What the reuse register found | Use for commerce | Decision |
| --- | --- | --- | --- |
| POII (public, 13 Dec) | PostgreSQL job runner with leases, backoff, cancellation; resumable uploads | Pattern for a durable commerce outbox if one is needed | Pattern only; Matlao's worker already re-reads state each tick. |
| cetech-woocommerce-delivery-engine (public, 6 Dec, PHP) | WordPress plugin: operation identity, background queue for delivery | A WordPress-side "do not ship" guard plugin could follow its plugin structure | Candidate for a WordPress plugin that refuses to mark `_matlao_dispatch_hold=yes` orders Completed; needs WordPress access and owner approval. Not imported. |
| cetech_commerce_bridge (private, Frappe/Python) | Outbox/sender with attempt history and "not confirmed" outcomes; receiving side incomplete | Idea: record unknown remote outcomes separately from failures | Pattern; Matlao's `woo_synced_stage` retry is the minimal equivalent. |
| cetech_pim (private, Frappe/Python) | Product information, AI proposals with review | Future product enrichment | Not plug-compatible with TypeScript; no use now. |
| cetech-erp, cetech-platform (Frappe/ERPNext) | ERP deployment and operations | Accounting hand-off target, if the owner chooses ERPNext | Owner decision; CSV export until then. |
| cetech-pwa-pos (public, Oct) | Local drafts, update safety in a PWA | In-store pickup handover screen (future) | Pattern only. |
| Adohi (private) | Entitlements and in-process policy; the register notes the policy ignores its resource argument | Plan entitlements | Not reused for money or entitlements; Matlao's plan checks stay local (M-052). |
| Monitoring-Stack (private) | Compose, alert rules | Alerts on `csp_violation`, webhook failures, refund age | Ops follow-up. |
| Tool-Tracker (public) | Collection policy, architecture checks | — | No commerce use. |
| Tool-Tracker-empty, Adohi-empty | Empty placeholders | — | — |

## Rules kept

- Licences and exact revisions must be recorded before any code is copied (register §4). Nothing was copied in this work.
- PHP and Frappe donors are not plug-compatible with the NestJS API; reuse means patterns and contracts, not imports.
- Matlao never becomes a second authority for something WooCommerce owns (see the source-of-truth matrix in [COMMERCE-AUDIT.md](COMMERCE-AUDIT.md#source-of-truth-matrix)).
