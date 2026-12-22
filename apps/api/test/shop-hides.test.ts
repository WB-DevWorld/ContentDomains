import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { ShopService } from '../dist/shop/shop.service.js';
import { medusaIds } from '../dist/shop/shop-hides.js';

// M-130: staff hide a product, or every product of one owner in one store. Matlao can only
// hide; what may be sold is decided upstream. Hides apply at once everywhere and stay readable.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const actor = (displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName });
const admin = actor('Staff Admin');
const member = actor('Ama Mensah');

const U = (n: number) => String(n).padStart(26, '0').replace(/^0/, 'A');
const P1 = `prod_${U(1)}`; const V1 = `variant_${U(11)}`;
const P2 = `prod_${U(2)}`; const V2 = `variant_${U(21)}`;
const P3 = `prod_${U(3)}`; const V3 = `variant_${U(31)}`;
const price = (amount: number) => ({ calculated_amount: amount, currency_code: 'ghs' });
const one = (id: string, variant: string, title: string, owner: string) => ({ id, title, status: 'published', metadata: { company: 'cb', company_name: 'Consolidated Businesses', owner, owner_name: owner.toUpperCase() },
  options: [{ id: `o-${id}`, title: 'Default', values: [{ value: 'Default' }] }], variants: [{ id: variant, manage_inventory: true, inventory_quantity: 5, calculated_price: price(100), options: [{ value: 'Default', option: { title: 'Default' } }] }] });
const products = [one(P1, V1, 'Comb', 'kingsales'), one(P2, V2, 'Brush', 'kingsales'), one(P3, V3, 'Wig cap', 'flairoc')];
const fetcher = async (url: string) => {
  const parsed = new URL(url);
  if (parsed.pathname === '/store/regions') return Response.json({ regions: [{ id: 'reg_gh', currency_code: 'ghs' }] });
  if (parsed.pathname === '/store/products') return Response.json({ products, count: products.length });
  return new Response('missing', { status: 404 });
};
const TOKEN = 'partner-token-0123456789abcdef';
const env = { MATLAO_BILLING_MODE: 'test', APP_ORIGIN: 'https://staging.example.test', MATLAO_SHOP_HIDES_TOKEN: TOKEN,
  MATLAO_SHOP_STORES: JSON.stringify([{ key: 'cb', kind: 'medusa', mode: 'sell', label: 'Matlao shop', url: 'https://medusa.example.test', publishableKey: 'pk_0123456789abcdef0123' }]) };
const shop = new ShopService(database as any, null, { env, fetcher: fetcher as any });
const ids = async () => ((await shop.catalog()) as any).products.map((p: any) => p.id);

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  const all = (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort();
  for (const name of [...all, '0077_shop_hides.sql']) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const [index, account] of [admin, member].entries()) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [account.accountId, account.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, account.displayName, `hides${index}@example.test`]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
});

test('only admins and shop staff hide, and a hide needs a reason and something real to hide', async () => {
  await assert.rejects(shop.addHide(member as any, { kind: 'product', target: `med-cb-${V1}`, reason: 'Complaint' }), /staff role/);
  await assert.rejects(shop.addHide(admin as any, { kind: 'product', target: `med-cb-${V1}` }), /reason/);
  await assert.rejects(shop.addHide(admin as any, { kind: 'product', target: `med-cb-${U(99)}`, reason: 'Typo' }), /not in the catalogue/);
  await assert.rejects(shop.addHide(admin as any, { kind: 'owner', store: 'cb', target: 'nobody', reason: 'Typo' }), /No product of that owner/);
});

test('a hidden product leaves the catalogue, its page, the bag and checkout at once', async () => {
  await shop.setQuantity(member as any, `med-cb-${V1}`, { quantity: 1 });
  const { hide } = await shop.addHide(admin as any, { kind: 'product', target: `med-cb-${V1}`, reason: 'Community rule complaint' });
  assert.equal(hide.label, 'Comb');
  assert.equal(hide.store, 'cb');
  assert.deepEqual(await ids(), [`med-cb-${V2}`, `med-cb-${V3}`]);
  await assert.rejects(shop.product(`med-cb-${V1}`), /not|found|offered/i);
  const bag: any = await shop.bag(member as any);
  assert.equal(bag.lines[0].available, false);
  await assert.rejects(shop.setQuantity(member as any, `med-cb-${V1}`, { quantity: 2 }), /no longer offered/);
  await assert.rejects(shop.addHide(admin as any, { kind: 'product', target: `med-cb-${V1}`, reason: 'Again' }), /not in the catalogue|already hidden/);
  // Staff still see it, marked hidden.
  const view: any = await shop.adminView(admin as any);
  assert.equal(view.products.find((p: any) => p.id === `med-cb-${V1}`).hidden, true);
  assert.equal(view.hides.length, 1);
  // Lifting brings it back and keeps the record.
  await shop.liftHide(admin as any, hide.id, { reason: 'Resolved' });
  assert.deepEqual(await ids(), [`med-cb-${V1}`, `med-cb-${V2}`, `med-cb-${V3}`]);
  const history: any = await shop.adminHides(admin as any, true);
  assert.equal(history.hides[0].liftReason, 'Resolved');
  assert.equal((await shop.adminHides(admin as any, false) as any).hides.length, 0);
  await shop.setQuantity(member as any, `med-cb-${V1}`, { quantity: 0 });
});

test('an owner hide covers every product of that owner in that store', async () => {
  const { hide } = await shop.addHide(admin as any, { kind: 'owner', store: 'cb', target: 'kingsales', reason: 'Paused by staff' });
  assert.equal(hide.label, 'KINGSALES');
  assert.deepEqual(await ids(), [`med-cb-${V3}`]);
  await assert.rejects(shop.addHide(admin as any, { kind: 'owner', store: 'cb', target: 'kingsales', reason: 'Twice' }), /already hidden/);
  const audit = await sql.query("SELECT count(*)::int AS n FROM audit_events WHERE action='shop.hide_added'");
  assert.ok((audit.rows[0] as any).n >= 2);

  // Upstream teams read the active list with the partner token, with Medusa ids and no staff names.
  await assert.rejects(shop.partnerHides(undefined), /partner token/);
  await assert.rejects(shop.partnerHides('Bearer wrong-token-0123456789abcdef'), /partner token/);
  const listed: any = await shop.partnerHides(`Bearer ${TOKEN}`);
  assert.deepEqual(listed.hides.map((h: any) => [h.kind, h.store, h.target, h.owner]), [['owner', 'cb', 'kingsales', 'kingsales']]);
  assert.equal(JSON.stringify(listed).includes(admin.identityId), false);
  await shop.liftHide(admin as any, hide.id, {});
  // Without a token set, the list is off.
  const closed = new ShopService(database as any, null, { env: { ...env, MATLAO_SHOP_HIDES_TOKEN: '' }, fetcher: fetcher as any });
  await assert.rejects(closed.partnerHides(`Bearer ${TOKEN}`), /partner token/);
});

test('Medusa ids are read from Matlao product ids', () => {
  assert.deepEqual(medusaIds(`med-cb-${V1}`), { product: null, variant: V1 });
  assert.deepEqual(medusaIds(`med-cb-${P2}-${V2}`), { product: P2, variant: V2 });
  assert.deepEqual(medusaIds(`med-cb-${P2}`), { product: P2, variant: null });
  assert.equal(medusaIds('woo-12'), null);
});
