import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Fetcher } from '../billing/woocommerce.js';
import { cachedFile, MAX_CACHED_FILE_BYTES, mediaCacheConfig } from '../media-cache.js';
import type { Product } from './shop.service.js';

// M-229: small copies of the shops' product photos. The shops' sites hold the originals, often several
// hundred kilobytes for a card a few centimetres wide, and a phone on a slow connection waited eight
// seconds for the first one. Matlao makes two smaller copies of a photo when somebody first asks for
// them and keeps them beside the members' photos (media-cache.ts). A photo that already comes with
// sizes of its own (M-181) keeps those. Whatever goes wrong, the original is shown as before.

export const PICTURE_WIDTHS = [400, 800] as const;
/** ffmpeg arguments for a small copy; `format` is what the photo's first bytes say it is, so ffmpeg opens nothing else. */
export const pictureArgs = (input: string, output: string, format: string, width: number) =>
  ['-nostdin', '-v', 'error', '-protocol_whitelist', 'file,pipe', '-max_pixels', '50000000', '-f', format, '-i', input, '-map_metadata', '-1', '-threads', '1', '-frames:v', '1', '-vf', `scale='min(${width},iw)':-2`, '-c:v', 'libwebp', '-quality', '75', '-y', output];

function pictureFormat(bytes: Buffer): string | null {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpeg_pipe';
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png_pipe';
  return bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP' ? 'webp_pipe' : null;
}

/** The sites the shops' photos come from: what the pages' security policy allows (next.config.ts). */
const PICTURE_HOST = /^(?:flairoc\.com|(?:[a-z0-9-]+\.)*cetechbpa\.com)$/;
const PICTURE_ID = /^[A-Za-z0-9_-]{22}$/;
const FETCH_MS = 6_000;
/** Nobody waits longer than this for a copy; the original goes out and the copy is there for the next person. */
const WAIT_MS = 2_500;
/** A photo that could not be made small, or a site that does not answer, is not tried again for this long. */
const FAILED_MS = 10 * 60_000;
/** People waiting for a photo to be made; from then on the original is the quicker answer. */
const MOST_WAITING = 24;
const MOST_KNOWN = 20_000;
const exec = promisify(execFile);
const WEEK_MS = 7 * 86_400_000;

/** Not a fault of the photo: it may be tried again at once. */
class Busy extends Error {}

export class ShopPictures {
  /** Only photos of products in the shop have an address here, so nobody can have another site's files fetched. */
  private readonly known = new Map<string, string>();
  /** Photos by their id, sites by their name. */
  private readonly failed = new Map<string, number>();
  private last: Promise<unknown> = Promise.resolve();
  private waiting = 0;
  constructor(private readonly env: NodeJS.ProcessEnv, private readonly fetcher: Fetcher = fetch, private readonly now = Date.now, private readonly waitMs = WAIT_MS) {}

  /** MATLAO_SHOP_PICTURES=off shows the originals again; addresses that browsers still hold lead to them. */
  private on() { return this.env.MATLAO_SHOP_PICTURES?.trim().toLowerCase() !== 'off' && mediaCacheConfig(this.env) !== null; }
  private failedLately(what: string) { const at = this.failed.get(what); return at !== undefined && this.now() - at < FAILED_MS; }
  private fail(what: string) { if (this.failed.size > 1000) this.failed.clear(); this.failed.set(what, this.now()); }

  /** The product with small copies of its photos to choose from. */
  withSizes(product: Product): Product {
    return { ...product, images: product.images.map((image) => {
      const id = image.sizes ? null : this.remember(image.src);
      return id && this.on() ? { ...image, sizes: PICTURE_WIDTHS.map((width) => ({ src: `/api/shop/pictures/${id}/${width}.webp`, width })) } : image;
    }) };
  }

  private remember(src: string): string | null {
    let url: URL;
    try { url = new URL(src); } catch { return null; }
    if (url.protocol !== 'https:' || url.port || url.username || url.password || !PICTURE_HOST.test(url.hostname) || !/\.(?:jpe?g|png|webp)$/i.test(url.pathname)) return null;
    const id = createHash('sha256').update(url.href).digest('base64url').slice(0, 22);
    if (!this.known.has(id)) {
      if (this.known.size >= MOST_KNOWN) this.known.delete(this.known.keys().next().value!);
      this.known.set(id, url.href);
    }
    return id;
  }

  isKnown(id: string): boolean { return this.known.has(id); }

  /** A file with the small copy, or the address of the original when there is none; null for a photo that is not in the shop. */
  async picture(id: string, name: string): Promise<{ file: string } | { original: string } | null> {
    const width = PICTURE_WIDTHS.find((w) => name === `${w}.webp`);
    const src = width && PICTURE_ID.test(id) ? this.known.get(id) : undefined;
    if (!width || !src) return null;
    const cache = mediaCacheConfig(this.env);
    const site = new URL(src).hostname;
    if (!cache || !this.on() || this.failedLately(id) || this.failedLately(site)) return { original: src };
    // The shop may put another photo at the same address, so a copy is made again every week.
    const copy = cachedFile(cache, `shop-picture|${src}|${width}|${Math.floor(this.now() / WEEK_MS)}`, () => this.inTurn(() => this.small(src, width)))
      .catch((error: unknown) => { if (!(error instanceof Busy)) this.fail(id); return null; });
    let timer: NodeJS.Timeout | undefined;
    const tired = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), this.waitMs); });
    const file = await Promise.race([copy, tired]);
    clearTimeout(timer);
    return file ? { file } : { original: src };
  }

  /** One photo at a time: making one keeps a processor busy, and the pages come first. */
  private async inTurn(make: () => Promise<Buffer>): Promise<Buffer> {
    if (this.waiting >= MOST_WAITING) throw new Busy();
    this.waiting += 1;
    const mine = this.last.then(make, make);
    this.last = mine.catch(() => undefined);
    try { return await mine; } finally { this.waiting -= 1; }
  }

  private async small(src: string, width: number): Promise<Buffer> {
    const site = new URL(src).hostname;
    // The site stopped answering while this photo waited its turn.
    if (this.failedLately(site)) throw new Busy();
    // A redirect is not followed: it is an answer that is no photo, and says nothing about the site's other photos.
    const response = await this.fetcher(src, { headers: { accept: 'image/webp,image/png,image/jpeg' }, redirect: 'manual', signal: AbortSignal.timeout(FETCH_MS) })
      .catch((error: unknown) => { this.fail(site); throw error; });
    const tooBig = Number(response.headers.get('content-length') ?? 0) > MAX_CACHED_FILE_BYTES;
    if (!response.ok || tooBig || !/^image\/(?:jpeg|png|webp)\b/i.test(response.headers.get('content-type') ?? '') || !response.body) {
      void response.body?.cancel().catch(() => undefined);
      throw new Error('This photo can’t be used.');
    }
    const parts: Uint8Array[] = []; let size = 0;
    for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += part.byteLength;
      if (size > MAX_CACHED_FILE_BYTES) throw new Error('This photo is too large.');
      parts.push(part);
    }
    const bytes = Buffer.concat(parts), format = pictureFormat(bytes);
    if (!format) throw new Error('This file is not a photo.');
    const dir = await mkdtemp(join(tmpdir(), 'matlao-shop-'));
    try {
      const input = join(dir, 'input'), output = join(dir, 'small.webp');
      await writeFile(input, bytes);
      await exec('ffmpeg', pictureArgs(input, output, format, width), { timeout: 15_000, maxBuffer: 128 * 1024 });
      return await readFile(output);
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
}
