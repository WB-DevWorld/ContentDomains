// The visitor and the saver of rehearse.sh. Four times a second:
//   read <load balancer>             opens the home page and the API's ready address by https
//   save <password> <server,server,server>   saves a row in the main database, wherever it is,
//                                    and writes down each id that the database confirmed
import { appendFileSync, readFileSync } from 'node:fs';
import { request } from 'node:https';
import { createRequire } from 'node:module';

const [, , what, first, second] = process.argv;
const write = (file, row) => appendFileSync(file, JSON.stringify(row) + '\n');
if (what === 'read') {
  const ca = readFileSync('/origin.pem'); // the pretend servers' certificate, made by rehearse.sh
  const get = (path) => new Promise((resolve) => {
    const req = request({ host: first, servername: 'matlao.com', path, ca, agent: false, timeout: 5000, headers: { host: 'matlao.com' } },
      (res) => { res.resume(); res.on('end', () => resolve(res.statusCode < 400 || `${res.statusCode}`)); });
    req.on('timeout', () => req.destroy(new Error('no answer')));
    req.on('error', (error) => resolve(error.message)); req.end();
  });
  setInterval(async () => { const t = Date.now(), ok = await get('/'); write('/tmp/reads.jsonl', { t, ok: ok === true, why: ok === true ? undefined : ok }); }, 250);
} else if (what === 'save') {
  const { Client } = createRequire('/app/apps/api/package.json')('pg');
  const servers = second.split(',');
  setInterval(async () => {
    const t = Date.now();
    // As a server's own HAProxy does: go where Patroni says that the main database is.
    const asked = await Promise.all(servers.map((ip) => fetch(`http://${ip}:8008/primary`, { signal: AbortSignal.timeout(2000) }).then((r) => (r.ok ? ip : null), () => null)));
    const host = asked.find(Boolean);
    if (!host) return write('/tmp/saves.jsonl', { t, ok: false, why: 'no main database' });
    const client = new Client({ host, user: 'matlao_runtime', password: first, database: 'matlao', ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 3000, query_timeout: 5000 });
    client.on('error', () => undefined);
    try { await client.connect(); const { rows } = await client.query('INSERT INTO rehearsal_saves DEFAULT VALUES RETURNING id'); write('/tmp/saves.jsonl', { t, ok: true, id: rows[0].id }); }
    catch (error) { write('/tmp/saves.jsonl', { t, ok: false, why: error.message }); }
    finally { client.end().catch(() => undefined); }
  }, 250);
}
