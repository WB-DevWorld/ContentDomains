import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ShopPictures } from '../dist/shop/pictures.js';

const SRC = 'https://cetechbpa.com/gh/wp-content/uploads/lamp.png';
const product = (images: unknown[]) => ({ id: 'med-1', images }) as any;
const ids = (pictures: ShopPictures, src: string) => pictures.withSizes(product([{ src, alt: 'Lamp' }])).images[0].sizes?.map((one: any) => one.src.split('/').slice(4));

test('M-229: a shop photo gets two small copies, made once and kept', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'matlao-pictures-test-'));
  try {
    const photo = join(dir, 'lamp.png');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=1200x900', '-frames:v', '1', photo]);
    const bytes = await readFile(photo);
    let asked = 0;
    const pictures = new ShopPictures({ MATLAO_MEDIA_CACHE_DIR: join(dir, 'cache') }, async () => { asked += 1; return new Response(bytes, { headers: { 'content-type': 'image/png' } }); });
    const [[id, small], [, large]] = ids(pictures, SRC)!;
    const [one, same] = await Promise.all([pictures.picture(id, small), pictures.picture(id, small)]) as { file: string }[];
    assert.equal(one.file, same.file);
    assert.equal(asked, 1);
    const wide = await pictures.picture(id, large) as { file: string };
    const width = (file: string) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width', '-of', 'csv=p=0', file]).toString().trim());
    assert.deepEqual([width(one.file), width(wide.file)], [400, 800]);
    assert.equal((await readFile(one.file)).toString('latin1', 8, 12), 'WEBP');
    assert.equal(await pictures.picture(id, '4000.webp'), null, 'no other sizes');
    assert.equal(await pictures.picture('A'.repeat(22), small), null, 'only photos of products in the shop');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('M-229: only photos on the shops’ own sites get copies, and the PIM’s own sizes stay', () => {
  const pictures = new ShopPictures({ MATLAO_MEDIA_CACHE_DIR: '/tmp/never-written' });
  for (const src of ['https://elsewhere.test/a.png', 'http://cetechbpa.com/a.png', 'https://cetechbpa.com.evil.test/a.png', 'https://evilcetechbpa.com/a.png', 'https://user:pw@cetechbpa.com/a.png', 'https://cetechbpa.com:8443/a.png', 'https://cetechbpa.com/a.svg', '/media/shop/comb.webp'])
    assert.equal(ids(pictures, src), undefined, src);
  assert.ok(ids(pictures, 'https://pim.cetechbpa.com/media/a.JPG'));
  const own = [{ src: SRC + '?small', width: 300 }];
  assert.deepEqual(pictures.withSizes(product([{ src: SRC, alt: '', sizes: own }])).images[0].sizes, own);
  assert.equal(new ShopPictures({}).withSizes(product([{ src: SRC, alt: '' }])).images[0].sizes, undefined, 'without a folder to keep them there are none');
  assert.equal(new ShopPictures({ MATLAO_MEDIA_CACHE_DIR: '/tmp/never-written', MATLAO_SHOP_PICTURES: 'off' }).withSizes(product([{ src: SRC, alt: '' }])).images[0].sizes, undefined);
});

test('M-229: whatever goes wrong, the original is the answer, and it is not tried again at once', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'matlao-pictures-test-'));
  try {
    let first = true;
    for (const answer of [
      () => new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/' } }), () => new Response('no', { status: 403 }), () => new Response('<html>', { headers: { 'content-type': 'text/html' } }),
      () => new Response('#EXTM3U\nfile:///etc/passwd', { headers: { 'content-type': 'image/png' } }),
      () => new Response('x', { headers: { 'content-type': 'image/png', 'content-length': String(1e9) } }), () => { throw new Error('unreachable'); },
    ]) {
      let asked = 0, now = 1e12;
      const pictures = new ShopPictures({ MATLAO_MEDIA_CACHE_DIR: dir }, async () => { asked += 1; return answer(); }, () => now);
      const [[id, small]] = ids(pictures, SRC)!;
      assert.deepEqual(await pictures.picture(id, small), { original: SRC });
      await pictures.picture(id, small);
      assert.equal(asked, 1);
      if (first) { await pictures.picture(ids(pictures, SRC + '?other')![0][0], small); assert.equal(asked, 2, 'the site’s other photos are still tried'); asked = 1; }
      now += 11 * 60_000;
      await pictures.picture(id, small);
      assert.equal(asked, 2);
      first = false;
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('M-229: while a shop’s site hangs nobody waits long, and it is left alone for a while', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'matlao-pictures-test-'));
  try {
    let asked = 0, giveUp = () => {};
    const pictures = new ShopPictures({ MATLAO_MEDIA_CACHE_DIR: dir }, () => { asked += 1; return new Promise((_, reject) => { giveUp = () => reject(new Error('timeout')); }); }, Date.now, 60);
    const all = [1, 2, 3, 4].map((n) => ids(pictures, SRC + '?' + n)![0]);
    const from = Date.now();
    const answers = await Promise.all(all.map(([id, small]) => pictures.picture(id, small)));
    assert.ok(Date.now() - from < 1000, 'together, not one after the other');
    assert.deepEqual(answers, [1, 2, 3, 4].map((n) => ({ original: SRC + '?' + n })));
    giveUp();
    await new Promise((resolve) => setTimeout(resolve, 20));
    const next = ids(pictures, SRC + '?5')![0];
    const again = Date.now();
    assert.deepEqual(await pictures.picture(next[0], next[1]), { original: SRC + '?5' });
    assert.ok(Date.now() - again < 40, 'at once');
    assert.equal(asked, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('M-229: an address that a browser still holds leads to the original once copies are off', async () => {
  const [[id, small]] = ids(new ShopPictures({ MATLAO_MEDIA_CACHE_DIR: '/tmp/never-written' }), SRC)!;
  const off = new ShopPictures({ MATLAO_MEDIA_CACHE_DIR: '/tmp/never-written', MATLAO_SHOP_PICTURES: 'off' });
  off.withSizes(product([{ src: SRC, alt: '' }]));
  assert.deepEqual(await off.picture(id, small), { original: SRC });
});
