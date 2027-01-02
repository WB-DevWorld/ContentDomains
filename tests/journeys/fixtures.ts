import { createRequire } from 'node:module';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { test as base, expect, type BrowserContext, type Locator, type Page } from 'playwright/test';
import { ORIGIN } from './stack/ports.mjs';

const { Pool } = createRequire(new URL('../../apps/api/package.json', import.meta.url))('pg');
export const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const photoBytes = statSync(new URL('./files/look.jpg', import.meta.url)).size;

/** Names differ on every run, so a second run on the same database cannot pass on old rows. */
export const unique = (name: string) => `${name} ${randomBytes(3).toString('hex')}`;

/** Signs in through Matlao's own sign-in, answered by the stand-in AccessLobby. */
export async function signIn(page: Page, person: string, returnTo = '/') {
  // Each person starts from an address of their own, as behind Cloudflare. From one address Matlao takes 100 sign-ins
  // a minute, and on a fast computer all journeys together need more. Only this request carries it: a header on
  // every request would also go to the file store.
  const login = '**/api/auth/login?*';
  const address = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
  await page.route(login, route => route.continue({ headers: { ...route.request().headers(), 'cf-connecting-ip': address } }));
  await page.goto('/api/auth/login?returnTo=' + encodeURIComponent(returnTo));
  const answer = async () => {
    await page.getByLabel('Who is signing in?').fill(person);
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.waitForURL(url => url.origin === ORIGIN && !url.pathname.startsWith('/api/'));
  };
  await answer();
  if (new URL(page.url()).searchParams.has('age')) { await sayAdult(page); await answer(); }
  await page.unroute(login);
}

/** Somebody new to Matlao says once that they are 18 or older, and goes on to the sign-in (M-238). */
export async function sayAdult(page: Page) {
  await page.getByRole('checkbox', { name: 'I am 18 or older' }).check();
  await page.getByRole('button', { name: 'Finish joining' }).click();
}

/** The question before a deletion (M-219): the person confirms at AccessLobby in the other window, then presses once more. */
export async function confirmIdentity(page: Page, person: string, press = 'Delete now') {
  const question = page.getByRole('dialog', { name: /^Confirm it’s you/ });
  const [window] = await Promise.all([page.waitForEvent('popup'), question.getByRole('button', { name: 'Confirm it’s you' }).click()]);
  await window.getByLabel('Who is signing in?').fill(person);
  await window.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('dialog').getByRole('button', { name: press, exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** A picture people can really see: it has arrived, not only its place on the page. */
export async function expectPhoto(image: Locator) {
  await expect(image).toBeVisible();
  // Another journey's newer post can push this one down the feed, and a photo loads only when somebody comes near it.
  await image.scrollIntoViewIfNeeded();
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth), { message: 'the photo loads' }).toBeGreaterThan(0);
}

export async function accountOf(person: string): Promise<string> {
  const { rows } = await db.query('SELECT account_id FROM identities WHERE display_name=$1', [person]);
  expect(rows, `${person} has one account`).toHaveLength(1);
  return rows[0].account_id;
}

/**
 * Gives somebody a staff role, as an operator does on a server. The app's own login may never write roles, so this
 * uses the login that prepares the throwaway database: the one in verify.yml, or MATLAO_JOURNEYS_OPERATOR_URL.
 */
export async function giveRole(person: string, role: string) {
  const operator = new URL(process.env.DATABASE_URL!);
  operator.username = 'matlao_migrator'; operator.password = 'test-only-migrator-password-0000001';
  const pool = new Pool({ connectionString: process.env.MATLAO_JOURNEYS_OPERATOR_URL ?? operator.href, max: 1 });
  try { await pool.query('INSERT INTO staff_roles(identity_id,role) SELECT id,$2 FROM identities WHERE display_name=$1', [person, role]); } finally { await pool.end(); }
}

export type Maker = { name: string; accountId: string; postId: string; serviceId: string; service: string; title: string };

/** Writes one published look in Osu and returns the place. */
export async function publishLook(accountId: string, collectionId: string, postId: string, title: string): Promise<string> {
  const assetId = randomUUID();
  const key = `ready/${assetId}`;
  const stored = await fetch(`${ORIGIN}/journey-media/${key}`, { method: 'PUT', headers: { 'x-amz-copy-source': 'journey-media/look.jpg' } });
  expect(stored.ok).toBe(true);
  const place = (await db.query("SELECT id FROM places WHERE name='Osu' AND parent_name='Accra' AND status='approved'")).rows[0].id;
  await db.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,derivative_key,small_key,small_width,small_height,share_key,content_type,rendered_content_type,byte_length,width,height,upload_expires_at)
    VALUES($1,$2,'image','ready','look.jpg',$3,$4,$3,$3,480,600,$3,'image/jpeg','image/jpeg',$5,480,600,now())`, [assetId, accountId, key, 'incoming/' + assetId, photoBytes]);
  await db.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,title,caption,style_category,status,published_at)
    VALUES($1,$2,$3,'journey',$4,$5,$6,'Neat parts, light on the scalp.','Braids','published',now())`, [postId, accountId, postId, collectionId, place, title]);
  await db.query('INSERT INTO post_media(post_id,asset_id,position,description) VALUES($1,$2,0,$3)', [postId, assetId, 'Knotless braids from the back']);
  return place;
}

/**
 * A maker in Osu, Accra, with one published look and one service that can be booked. The
 * account comes from a real sign-in; only what they had already published is written directly.
 */
async function makerInOsu(open: Open): Promise<Maker> {
  const name = unique('Efua Maker');
  await (await open(name)).context().close();
  const accountId = await accountOf(name);
  const [postId, serviceId, collectionId] = Array.from({ length: 3 }, () => randomUUID());
  const service = unique('Knotless braids');
  const title = unique('Waist-length knotless braids');
  await db.query('INSERT INTO collections(id,account_id,name) VALUES($1,$2,$3)', [collectionId, accountId, 'Braids']);
  const place = await publishLook(accountId, collectionId, postId, title);
  await db.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id,price_minor,price_currency,duration_minutes)
    VALUES($1,$2,$3,'journey','service',$4,'Small knotless braids, hair included.',$5,40000,'GHS',240)`, [serviceId, accountId, serviceId, service, place]);
  await db.query("INSERT INTO post_attachments(id,post_id,offering_id,provider_account_id,kind) VALUES($1,$2,$3,$4,'own')", [randomUUID(), postId, serviceId, accountId]);
  await db.query('INSERT INTO offering_booking_fees(offering_id,salon_fee_bps) VALUES($1,1000)', [serviceId]);
  await db.query(`INSERT INTO booking_payouts(account_id,business_name,settlement_kind,bank_code,account_last4,subaccount_code,mode,link_key)
    VALUES($1,$2,'mobile_money','MTN','0000','ACCT_journey','simulate',$3)`, [accountId, name, randomBytes(18).toString('base64url')]);
  return { name, accountId, postId, serviceId, service, title };
}

/** One more look by the same maker, beside the first. */
export async function anotherLook(maker: Maker): Promise<string> {
  const id = randomUUID();
  const { rows } = await db.query('SELECT collection_id FROM posts WHERE id=$1', [maker.postId]);
  await publishLook(maker.accountId, rows[0].collection_id, id, unique('Second look'));
  return id;
}

/** Puts a second photo beside the first one of the maker's look. */
export async function addPhoto(maker: Maker): Promise<void> {
  const assetId = randomUUID();
  await db.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,derivative_key,small_key,small_width,small_height,share_key,content_type,rendered_content_type,byte_length,width,height,upload_expires_at)
    SELECT $2,m.account_id,m.kind,m.status,m.file_name,$3,$4,m.derivative_key,m.small_key,m.small_width,m.small_height,m.share_key,m.content_type,m.rendered_content_type,m.byte_length,m.width,m.height,now()
    FROM media_assets m JOIN post_media p ON p.asset_id=m.id WHERE p.post_id=$1 AND p.position=0`, [maker.postId, assetId, 'original/' + assetId, 'incoming/' + assetId]);
  await db.query("INSERT INTO post_media(post_id,asset_id,position,description) VALUES($1,$2,1,'Knotless braids from the side')", [maker.postId, assetId]);
}

/** Gives the maker's look a public voice note. Its sound is not in the pretend storage: only the player is looked at. */
export async function addVoiceNote(maker: Maker): Promise<void> {
  const assetId = randomUUID();
  await db.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,derivative_key,content_type,rendered_content_type,byte_length,duration_seconds,waveform,upload_expires_at)
    VALUES($1,$2,'audio','ready','voice.m4a',$3,$4,$3,'audio/mp4','audio/mp4',1000,75,'{40,90,60}',now())`, [assetId, maker.accountId, 'original/' + assetId, 'incoming/' + assetId]);
  await db.query("UPDATE posts SET narration_asset_id=$2,narration_visibility='public',narration_transcript='Neat parts, light on the scalp.' WHERE id=$1", [maker.postId, assetId]);
}

type Open = (person: string, returnTo?: string) => Promise<Page>;
type Journey = {
  /** Someone signed in, in a browser of their own, on the page they came for. */
  open: Open;
  maker: Maker;
};

/** Any page error or server failure fails the journey, even when the steps still work. */
export const test = base.extend<Journey & { faults: string[] }>({
  faults: [async ({ context }, use) => {
    const faults: string[] = [];
    watch(context, faults);
    await use(faults);
    expect(faults, 'no page error and no server failure on the way').toEqual([]);
  }, { auto: true }],
  open: async ({ browser, faults, contextOptions }, use) => {
    await use(async (person, returnTo = '/') => {
      const context = await browser.newContext(contextOptions);
      watch(context, faults);
      const page = await context.newPage();
      await signIn(page, person, returnTo);
      return page;
    });
  },
  maker: async ({ open }, use) => { await use(await makerInOsu(open)); },
});

// When somebody moves on while a page still loads, WebKit reports each read it stopped as an error of the page:
// "/localhost:3100/api/shop due to access control checks." Only Matlao's own addresses are let through: they
// cannot fail an access check, and a read that matters still shows in the steps.
const stoppedByMovingOn = (context: BrowserContext, message: string) => context.browser()?.browserType().name() === 'webkit'
  && message.replace(/^.*?(?=localhost:)/, '').startsWith(new URL(ORIGIN).host + '/') && message.endsWith('due to access control checks.');

// Not a fault: the browser says that it tells a watcher of sizes one frame later, so that the page can be drawn.
// Matlao does not report it either (error-reports.ts). Seen once in WebKit, on 31 December.
const oneFrameLater = (message: string) => message === 'ResizeObserver loop completed with undelivered notifications.';

function watch(context: BrowserContext, faults: string[]) {
  context.on('weberror', error => { const { message } = error.error(); if (!stoppedByMovingOn(context, message) && !oneFrameLater(message)) faults.push(message); });
  context.on('response', response => { if (response.status() >= 500) faults.push(`${response.status()} ${new URL(response.url()).pathname}`); });
}
export { expect };

/** The page has read all it needs. Before that a button can still be drawn afresh under the finger, or a visit not be noted yet. */
export const settled = (page: Page) => page.evaluate(() => new Promise<void>(resolve => {
  const watcher = new MutationObserver(() => { clearTimeout(quiet); quiet = setTimeout(done, 300); });
  const done = () => { watcher.disconnect(); clearTimeout(longest); resolve(); };
  let quiet = setTimeout(done, 300);
  const longest = setTimeout(done, 5_000);
  watcher.observe(document.documentElement, { subtree: true, childList: true, attributes: true });
}));
