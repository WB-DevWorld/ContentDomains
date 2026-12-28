// Answers the load balancer on port 8081: 200 when this server may get visitors, 503 when not (M-217).
//   - the website and the API must answer;
//   - the file /state/drain (scripts/cluster.sh drain) takes the server out, for a release;
//   - when only this server cannot use the database for a minute, it goes out. When nobody can, for
//     example during a takeover, all stay in: Matlao's own page explains it better than no answer.
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

export const DATABASE_GRACE = 60_000;
/** What to answer. Pure. */
export function verdict({ drain, web, api, ready, notReadyFor, otherReady }) {
  if (drain) return [503, 'drained'];
  if (!web) return [503, 'website does not answer'];
  if (!api) return [503, 'API does not answer'];
  if (!ready && notReadyFor >= DATABASE_GRACE && otherReady) return [503, 'no database here, but elsewhere'];
  return [200, ready ? 'ok' : 'waiting for the database'];
}
async function main(env) {
  const good = (url) => fetch(url, { signal: AbortSignal.timeout(4000), redirect: 'manual' }).then((r) => { void r.body?.cancel(); return r.status < 400; }, () => false);
  const others = [env.NODE1_IP, env.NODE2_IP, env.NODE3_IP].filter((ip) => ip !== env.NODE_IP);
  const seen = { web: false, api: false, ready: false, otherReady: false, lastReady: Date.now() };
  const look = async () => {
    const [web, api, ready] = await Promise.all([good('http://web:3000/robots.txt'), good('http://matlao-api:3001/api/health/live'), good('http://matlao-api:3001/api/health/ready')]);
    const otherReady = ready ? false : (await Promise.all(others.map((ip) => good(`http://${ip}:8081/ready`)))).some(Boolean);
    Object.assign(seen, { web, api, ready, otherReady }, ready ? { lastReady: Date.now() } : {});
  };
  createServer((req, res) => {
    const [code, why] = req.url === '/ready' ? [seen.ready ? 200 : 503, seen.ready ? 'ready' : 'not ready']
      : verdict({ ...seen, drain: existsSync('/state/drain'), notReadyFor: Date.now() - seen.lastReady });
    res.writeHead(code, { 'content-type': 'text/plain' }).end(`${env.NODE_NAME} ${why}\n`);
  }).listen(8081);
  for (;;) { await look(); await new Promise((resolve) => setTimeout(resolve, 3000)); }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.env);
