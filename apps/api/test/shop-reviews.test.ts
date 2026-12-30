import 'reflect-metadata';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ProductReviews, reviewedProduct } from '../dist/shop/product-reviews.js';
import { AdminService } from '../dist/admin/admin.service.js';
import { ContentReviewsService } from '../dist/admin/content-reviews.js';
import { AccountDataService, purgeDueAccounts } from '../dist/content/account-data.js';

// M-146: shop product reviews by people who received the product, and comparing products.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database: any = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const actor = (displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName });
const ama = actor('Ama Mensah'), kofi = actor('Kofi Owusu'), moderator = actor('Moderator');
const product = (id: string, stock = 1) => ({ id, title: `Product ${id}`, description: '', category: 'Wigs', price: 10, currency: 'GHS', stock, image: null, pickup: false, sample: false, images: [], details: '', sku: null, attributes: [], categories: ['Wigs'], createdAt: null });
let down: string[] = [];
const shop = { products: async () => ({ products: [product('woo-1'), product('woo-2', 0), product('woo-10')], source: 'woocommerce', reason: null, down }) };
const reviews = new ProductReviews(database, shop as any);
const admin = new AdminService(database);

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  for (const who of [ama, kofi, moderator]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [who.accountId, who.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [who.identityId, 'https://shop.example.test', who.identityId, who.accountId, who.displayName]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'moderator')", [moderator.identityId]);
});
after(async () => { await pg.close(); });

async function order(who: typeof ama, productId: string, stage: string, extra: { backend?: string; delivered?: boolean } = {}) {
  await sql.query(`INSERT INTO shop_orders(id,account_id,stage,method,country,area,lines,goods_total,currency,backend,delivered_at) VALUES($1,$2,$3,'delivery','GH','Osu',$4::jsonb,10,'GHS',$5,CASE WHEN $6 THEN now() END)`,
    [randomUUID(), who.accountId, stage, JSON.stringify([{ productId, title: 'Lace unit', quantity: 1, unitPrice: 10 }]), extra.backend ?? 'woocommerce', extra.delivered ?? false]);
}
const text = { rating: 4, body: 'Soft, and true to length.' };

test('an option belongs to its product', () => {
  const ulid = '01HZX4T5V6W7X8Y9Z0A1B2C3D4';
  assert.deepEqual(['woo-1-22', 'woo-1', 'sample-lace-wig', 'wcs-flairoc-12', `med-cetech-prod_${ulid}-variant_${ulid}`, `med-cetech-variant_${ulid}`].map(reviewedProduct),
    ['woo-1', 'woo-1', 'sample-lace-wig', 'wcs-flairoc-12', `med-cetech-prod_${ulid}`, `med-cetech-variant_${ulid}`]);
});

test('only someone who received the product can review it, once, and may change it', async () => {
  await assert.rejects(reviews.write(ama as any, 'woo-1', text), /received this product/);
  await order(ama, 'woo-1-22', 'ready-to-dispatch');
  await assert.rejects(reviews.write(ama as any, 'woo-1', text), /received this product/, 'paid but not sent yet');
  await order(ama, 'woo-10', 'collected');
  await assert.rejects(reviews.write(ama as any, 'woo-1', text), /received this product/, 'woo-10 is another product');
  assert.equal((await reviews.list('woo-1', ama.accountId)).mayReview, false);
  await order(ama, 'woo-1-22', 'dispatched');
  assert.equal((await reviews.list('woo-1', ama.accountId)).mayReview, true);
  await reviews.write(ama as any, 'woo-1-22', text);
  const after = await reviews.write(ama as any, 'woo-1', { rating: 5, body: 'Still good after a month.' });
  assert.equal(after.items.length, 1);
  assert.deepEqual([after.items[0]!.rating, after.items[0]!.mine, Boolean(after.items[0]!.editedAt), after.summary], [5, true, true, { count: 1, average: 5 }]);
  await assert.rejects(reviews.write(ama as any, 'woo-1', { rating: 6, body: 'x' }), /1 to 5/);
  await assert.rejects(reviews.write(ama as any, '../x', text), /Choose a product/);
  await sql.query("UPDATE accounts SET deactivated_at=now(),deactivated_by='moderation' WHERE id=$1", [ama.accountId]);
  await assert.rejects(reviews.write(ama as any, 'woo-1', text), /cannot contact other members/);
  await sql.query('UPDATE accounts SET deactivated_at=NULL,deactivated_by=NULL WHERE id=$1', [ama.accountId]);
});

test('a connected store’s order counts once it has arrived, also when refunded later', async () => {
  const id = 'med-cetech-variant_01HZX4T5V6W7X8Y9Z0A1B2C3D4';
  await order(kofi, id, 'dispatched', { backend: 'medusa' });
  assert.equal((await reviews.list(id, kofi.accountId)).mayReview, false);
  await order(kofi, id, 'refunded', { backend: 'medusa', delivered: true });
  assert.equal((await reviews.list(id, kofi.accountId)).mayReview, true);
});

test('guests read reviews; blocked people do not see each other; the average is the same for all', async () => {
  await order(kofi, 'woo-1', 'collected');
  await reviews.write(kofi as any, 'woo-1', { rating: 2, body: 'It shed a lot.' });
  const guest = await reviews.list('woo-1');
  assert.deepEqual([guest.items.length, guest.mayReview, guest.summary], [2, false, { count: 2, average: 3.5 }]);
  await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [kofi.accountId, ama.accountId]);
  const seen = await reviews.list('woo-1', ama.accountId);
  assert.deepEqual([seen.items.map((item) => item.reviewer.displayName), seen.summary.count], [['Ama Mensah'], 2]);
  await sql.query('DELETE FROM account_blocks');
});

test('staff can hide a review; its writer can ask for another look, and it is in their data', async () => {
  const id = (await reviews.list('woo-1')).items.find((item) => item.reviewer.id === kofi.accountId)!.id;
  await admin.moderate(moderator as any, 'product_review', id, { action: 'flag', reason: 'spam', note: '', version: 1 });
  assert.equal((await admin.attentionSummary(moderator as any) as any).moderation.total, 1);
  await admin.moderate(moderator as any, 'product_review', id, { action: 'hide', reason: 'spam', note: '', version: 2 });
  assert.deepEqual((await admin.moderationQueue(moderator as any)).items.map((item: any) => [item.kind, item.title]), [['product_review', 'It shed a lot.']]);
  assert.deepEqual((await reviews.list('woo-1', kofi.accountId)).summary, { count: 1, average: 5 });
  assert.equal((await reviews.list('woo-1', kofi.accountId)).mayReview, false);
  await assert.rejects(reviews.write(kofi as any, 'woo-1', text), /no longer be changed/);
  const item = (await new ContentReviewsService(database).decisions(kofi as any)).items[0] as any;
  assert.deepEqual([item.noun, item.label, item.canAsk], ['shop review', 'It shed a lot.', true]);
  const exported = await new AccountDataService(database).exportData(kofi as any) as any;
  assert.deepEqual(exported.reviews.map((r: any) => [r.about, r.rating, r.status]), [['shop product', 2, 'hidden']]);
});

test('a deactivated writer’s review is hidden, a deleted one’s is gone, and people can take theirs back', async () => {
  const before = (await reviews.list('woo-1')).summary.count;
  await sql.query("UPDATE accounts SET deactivated_at=now(),deactivated_by='owner' WHERE id=$1", [ama.accountId]);
  const hidden = await reviews.list('woo-1');
  assert.deepEqual([hidden.items.length, hidden.summary.count], [before - 1, before - 1]);
  await sql.query('UPDATE accounts SET deactivated_at=NULL,deactivated_by=NULL WHERE id=$1', [ama.accountId]);
  await assert.rejects(reviews.remove(kofi as any, 'woo-1'), /can’t be deleted now/);
  await order(ama, 'woo-2', 'collected');
  await reviews.write(ama as any, 'woo-2', text);
  await reviews.remove(ama as any, 'woo-2');
  assert.deepEqual([(await reviews.list('woo-2', ama.accountId)).items.length, (await reviews.list('woo-2', ama.accountId)).mayReview], [0, true]);
  const gone = actor('Leaving');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [gone.accountId, gone.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [gone.identityId, 'https://shop.example.test', gone.identityId, gone.accountId, gone.displayName]);
  await order(gone, 'woo-10', 'collected');
  await reviews.write(gone as any, 'woo-10', text);
  await sql.query("INSERT INTO account_deletions(id,account_id,requested_by,requested_at,due_at) VALUES($1,$2,$3,now()-interval '31 days',now()-interval '1 day')", [randomUUID(), gone.accountId, gone.identityId]);
  await purgeDueAccounts(database);
  assert.equal((await sql.query('SELECT 1 FROM shop_product_reviews WHERE reviewer_account_id=$1', [gone.accountId])).rows.length, 0);
});

test('up to four products are compared in the order chosen, sold out included', async () => {
  const answer = await reviews.compare('woo-2,woo-1,woo-99') as any;
  assert.deepEqual([answer.products.map((p: any) => p.id), answer.missing, answer.reviews['woo-1'], answer.reviews['woo-2'], answer.incomplete], [['woo-2', 'woo-1'], ['woo-99'], { count: 1, average: 5 }, { count: 0, average: null }, false]);
  for (const bad of ['', undefined, 'a,b', 'woo-1,woo-2,woo-3,woo-4,woo-5']) await assert.rejects(reviews.compare(bad), /up to 4/);
});
