// Writes docs/reference/ from the code, so the lists of addresses, pages, tables and
// settings cannot drift from it. Run after changing any of them:
//   node scripts/docs/generate-reference.mjs            (needs pnpm install)
//   node scripts/docs/generate-reference.mjs --check    (says what is out of date, changes nothing)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8').replaceAll('\r\n', '\n');
const files = (folder, wanted) => readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile() && wanted(entry.name) && !/[\\/](node_modules|dist|\.next)([\\/]|$)/.test(entry.parentPath))
  .map(entry => relative(root, join(entry.parentPath, entry.name)).split(sep).join('/')).sort();
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const link = path => `[${path.split('/').at(-1)}](../../${path})`;
const page = (title, text, ...parts) => `# ${title}\n\n> **Generated from the code. Do not edit.** Run \`node scripts/docs/generate-reference.mjs\` after a change. Part of the [reference](README.md).\n\n${text}\n\n${parts.join('\n\n')}\n`;
const table = (head, rows) => [head, head.map(() => '---'), ...rows].map(row => `| ${row.join(' | ')} |`).join('\n');

/** Every route of the API with the sign-in check its handler makes. */
export function routesIn(source, file) {
  const found = [];
  const controllers = [...source.matchAll(/@Controller\((?:'([^']*)')?\)/g)];
  const marks = [...source.matchAll(/@(Get|Post|Put|Patch|Delete)\((?:'([^']*)')?\)/g)];
  marks.forEach((mark, index) => {
    const prefix = controllers.filter(item => item.index < mark.index).at(-1)?.[1] ?? '';
    // Up to the next address, or the class's own helpers after its last one.
    const body = source.slice(mark.index, marks[index + 1]?.index ?? source.length).split(/\n\s*(?:private|protected|static) /)[0]
      // A check whose refusal is caught lets a visitor through: `try { … } catch` or `.catch(…)`.
      .replace(/(\btry\s*\{[^}]*?)\b(?:requireFreshAccount|requireAccount|assertMutation)\(/g, '$1optionalAccount(')
      .replace(/\b(?:requireFreshAccount|requireAccount|assertMutation)\((?=[^()]*\)\.catch\()/g, 'optionalAccount(');
    const who = body.includes('assertRecentPassword(') ? 'Signed in, password just entered'
      : body.includes('assertMutation(') ? 'Signed in, allowed to change'
      : body.includes('optionalAccount(') && /require(?:Fresh)?Account\(/.test(body) ? 'Anyone for some requests, otherwise signed in'
      : body.includes('requireFreshAccount(') ? 'Signed in, checked with AccessLobby now'
      : body.includes('requireAccount(') ? 'Signed in'
      : /\boptionalAccount\(|\bvisitor\(/.test(body) ? 'Anyone; knows a signed-in viewer'
      : /this\.\w+\.\w+\(req(uest)?[,)]/.test(body) ? 'Decided in the service' : 'No member check';
    found.push({ method: mark[1].toUpperCase(), path: '/api/' + [prefix, mark[2]].filter(Boolean).join('/'), who, file });
  });
  return found;
}

/** Addresses the API answers before its controllers: `app.use` with a handler, not only a body reader. */
export function directRoutes(source, file) {
  return [...source.matchAll(/app\.use\('(\/api\/[^']+)',(.*)\);/g)]
    .filter(([, , rest]) => rest.replace(/^(?:json|raw)\(\{.*?\}\),?/, '').trim())
    .map(([, path]) => ({ method: 'Any', path, who: 'No member check', file }));
}

function apiRoutes() {
  const main = 'apps/api/src/main.ts';
  const routes = [...directRoutes(read(main), main), ...files('apps/api/src', name => name.endsWith('.ts')).flatMap(file => routesIn(read(file), file))]
    .sort((a, b) => byText(a.path, b.path) || byText(a.method, b.method));
  return page('API addresses', 'Every address the API answers. "Who" is the check made in the request handler itself. The service behind it adds the rest: ownership, plan, blocks and, for `/api/admin` addresses, the staff role. "Decided in the service" means the whole request is handed on; the service decides, and some of these are public. "No member check" means public, or protected another way such as a signature or a token: read the code. What each one accepts and returns is in the [API contract](../API-CONTRACT.md).',
    table(['Method', 'Address', 'Who', 'Code'], routes.map(route => [route.method, '`' + route.path + '`', route.who, link(route.file)])));
}

function webPages() {
  const rows = files('apps/web/src/app', name => /^(page|route)\.tsx?$/.test(name)).map(file => {
    const address = '/' + file.slice('apps/web/src/app/'.length).split('/').slice(0, -1).filter(part => !/^\(.*\)$/.test(part)).join('/');
    return [address, /page\.tsx$/.test(file) ? 'Page' : 'Answer', `[code](../../${file})`];
  }).sort((a, b) => byText(a[0], b[0]) || byText(a[1], b[1]));
  return page('Web pages', 'Every page and answer in the app folder. The web server also passes on `/api/` and `/stats/` and serves the files in `public`; see [next.config.ts](../../apps/web/next.config.ts). "Answer" means it returns data, not a page. A part in square brackets stands for a value.',
    table(['Address', 'Kind', 'Code'], rows.map(([address, kind, code]) => ['`' + address + '`', kind, code])));
}

/** Setting names with the comment block above each in .env.example. */
export function templateSettings(text) {
  const settings = new Map();
  let note = [], fresh = true;
  for (const line of text.split('\n')) {
    const name = /^([A-Z][A-Z0-9_]*)=/.exec(line)?.[1];
    if (name) { settings.set(name, note.join(' ')); fresh = true; }
    else if (line.startsWith('#')) { if (fresh) { note = []; fresh = false; } note.push(line.slice(1).trim()); }
    else { note = []; fresh = true; }
  }
  return settings;
}
/** Names only a test, a build tool or the machine sets. */
const NOT_SETTINGS = new Set(['PATH', 'DEBUG_SQL', 'GITHUB_EVENT_PATH', 'GITHUB_REPOSITORY', 'GITHUB_EVENT_NAME', 'OWNER_PATHS_HEAD', 'PGDATA', 'MATLAO_ATTACHMENT_LIMIT_PLUS']);
export function settingsRead() {
  const used = new Map();
  const add = (name, file) => { if (!NOT_SETTINGS.has(name)) used.set(name, (used.get(name) ?? new Set()).add(file)); };
  const code = [...files('apps/api/src', name => name.endsWith('.ts')), ...files('apps/web/src', name => /\.tsx?$/.test(name)), 'apps/web/next.config.ts'];
  for (const file of code) for (const match of read(file).matchAll(/(?:\benv\.|\bvalue\(')([A-Z][A-Z0-9_]+)\b/g)) add(match[1], file);
  for (const file of files('ops', name => name.endsWith('.yml'))) for (const match of read(file).matchAll(/(?<!\$)\$\{([A-Z][A-Z0-9_]+)/g)) add(match[1], file);
  return used;
}
function settings() {
  const used = settingsRead(), known = templateSettings(read('.env.example'));
  const names = [...new Set([...used.keys(), ...known.keys()])].sort(byText);
  const cell = text => text.replaceAll('|', '\\|').replaceAll('<', '&lt;');
  return page('Settings', 'Every setting the app or its Compose files read, with the note beside it in [.env.example](../../.env.example). A note can cover the group of settings below it. Real values live only in each server\'s protected file. Settings staff change in Admin are not here: they are rows in `platform_settings` and `commercial_settings`.',
    table(['Setting', 'Note', 'Read by'], names.map(name => ['`' + name + '`', cell(known.get(name) ?? '') || (known.has(name) ? 'See the template' : 'Not in the template'),
      [...(used.get(name) ?? [])].sort(byText).map(link).join(', ') || 'Scripts and Compose start-up'])));
}

async function database() {
  const { PGlite } = await import(pathToFileURL(createRequire(join(root, 'apps/api/package.json')).resolve('@electric-sql/pglite')).href);
  const db = new PGlite();
  const migrations = files('apps/api/migrations', name => /^\d+.*\.sql$/.test(name));
  const born = new Map();
  const tables = async () => (await db.query("SELECT tablename FROM pg_tables WHERE schemaname='public'")).rows.map(row => row.tablename);
  for (const file of migrations) {
    await db.exec(read(file));
    for (const name of await tables()) if (!born.has(name)) born.set(name, file);
  }
  const columns = (await db.query(`SELECT c.relname AS "table", a.attname AS name, format_type(a.atttypid,a.atttypmod) AS type, a.attnotnull AS required
    FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped ORDER BY c.relname, a.attnum`)).rows;
  const links = (await db.query(`SELECT DISTINCT c.relname AS "table", f.relname AS target FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_class f ON f.oid=k.confrelid WHERE k.contype='f'`)).rows;
  const names = (await tables()).sort(byText);
  await db.close();
  return page('Database tables', 'Every table after all [migrations](../../apps/api/migrations), read from a database built from them. The migration runner itself adds `schema_migrations`. A star marks a column that must have a value. How the tables fit together and the rules for changing them are in [Database design](../DATABASE.md).',
    table(['Table', 'Made by', 'Points to', 'Columns'], names.map(name => ['`' + name + '`', link(born.get(name)),
      links.filter(item => item.table === name).map(item => '`' + item.target + '`').sort(byText).join(', ') || 'Nothing',
      columns.filter(item => item.table === name).map(item => `\`${item.name}\` ${item.type}${item.required ? '*' : ''}`).join(', ')])));
}

export async function reference() {
  return { 'API-ROUTES.md': apiRoutes(), 'WEB-PAGES.md': webPages(), 'SETTINGS.md': settings(), 'DATABASE-TABLES.md': await database() };
}
/** The generated pages that no longer match the code. */
export async function staleReference() {
  return Object.entries(await reference()).filter(([name, text]) => {
    try { return read('docs/reference/' + name) !== text; } catch { return true; }
  }).map(([name]) => 'docs/reference/' + name);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--check')) {
    const stale = await staleReference();
    if (stale.length) { console.error('Out of date: ' + stale.join(', ') + '. Run node scripts/docs/generate-reference.mjs'); process.exitCode = 1; }
    else console.log('The generated reference matches the code.');
  } else {
    for (const [name, text] of Object.entries(await reference())) writeFileSync(join(root, 'docs/reference', name), text);
    console.log('Wrote docs/reference/.');
  }
}
