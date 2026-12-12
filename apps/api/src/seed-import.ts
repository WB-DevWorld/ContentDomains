/**
 * Stage 4 seeding from the command line (M-020, M-022). It runs the same SeedService
 * as POST /admin/managed-accounts/import and /admin/managed-accounts/:id/posts/import,
 * with the same account-manager check and Studio validation.
 *
 *   node dist/seed-import.js --manager <staff identity id> manifest.json
 *
 * The manifest is {"accounts":[{"importKey","displayName","plan"?,"posts":[...]}]}.
 * Each post is what the import route accepts: clientRequestId, collection, placeId,
 * mediaIds already in that account's library, optional narrationId, caption,
 * hashtags, mediaDescriptions, publishedAt, and rightsConfirmed:true. It prints
 * counts and errors only; it never prints post content.
 */
import { readFile } from 'node:fs/promises';
import { DatabaseService } from './database.js';
import { ContentService } from './content/content.service.js';
import { SeedService } from './admin/seed.service.js';

const args = process.argv.slice(2);
const managerAt = args.indexOf('--manager');
const manager = managerAt >= 0 ? args[managerAt + 1] : undefined;
const file = args.filter((_, index) => index !== managerAt && index !== managerAt + 1)[0];
if (!manager || !file) { process.stderr.write('Usage: node dist/seed-import.js --manager <staff identity id> manifest.json\n'); process.exit(2); }
const manifest = JSON.parse(await readFile(file, 'utf8')) as { accounts?: Record<string, unknown>[] };
if (!Array.isArray(manifest.accounts) || !manifest.accounts.length) { process.stderr.write('The manifest has no accounts.\n'); process.exit(2); }
const db = new DatabaseService();
const seed = new SeedService(db, new ContentService(db));
const staff = { identityId: manager, accountId: manager, plan: 'Free', displayName: 'Seed import' };
let failures = 0;
try {
  for (let start = 0; start < manifest.accounts.length; start += 100) {
    const batch = manifest.accounts.slice(start, start + 100);
    const created = await seed.importAccounts(staff, { accounts: batch.map(({ posts: _posts, ...account }) => account) });
    for (const [index, result] of created.results.entries()) {
      if (!result.id) { failures++; process.stdout.write(`Account ${result.importKey || start + index + 1}: ${result.error}\n`); continue; }
      const posts = Array.isArray(batch[index].posts) ? batch[index].posts as unknown[] : [];
      let made = 0;
      for (let from = 0; from < posts.length; from += 50) {
        const imported = await seed.importPosts(staff, result.id, { posts: posts.slice(from, from + 50) });
        made += imported.created;
        for (const item of imported.results) if (item.error) { failures++; process.stdout.write(`Account ${result.importKey}, post ${item.clientRequestId || '(no reference)'}: ${item.error}\n`); }
      }
      process.stdout.write(`Account ${result.importKey}: ${result.created ? 'created' : 'already existed'}, ${made} new post${made === 1 ? '' : 's'}.\n`);
    }
  }
} finally { await db.pool.end(); }
process.exit(failures ? 1 : 0);
