#!/usr/bin/env node
// Looks at Matlao from outside its servers (M-172), so that a server that is down altogether is
// noticed too: Matlao's own watch (apps/api/src/alerts) cannot tell when nothing is running.
// The workflow "Outside check" runs it every few minutes. A fault opens ONE issue assigned to the
// owner, which GitHub mails and shows in its app; the issue closes by itself when all is well.
// With the repository secret ALERT_PHONE_TOPIC (an ntfy topic) it also rings the owner's phone.
// The repository is public: nothing written here may say more than anyone can see from outside.
// Usage: node scripts/outside-check.mjs            prints what it found, changes nothing
//        node scripts/outside-check.mjs --tell     in Actions: also the issue and the phone
import { fileURLToPath } from 'node:url';

export const SITES = [
  { name: 'matlao.com', origin: 'https://matlao.com' },
  { name: 'staging', origin: 'https://staging.matlao.com', follows: 'main' },
];
/** Staging takes a green commit of main within about 20 minutes; much later, something is stuck. */
export const RELEASE_MINUTES = 60;
export const TITLE = 'Matlao needs attention: outside check';
const LABEL = 'outside-check';

/** One address: its status and answer, or status 0 when nothing came back. */
export async function read(fetcher, url) {
  try {
    const r = await fetcher(url, { signal: AbortSignal.timeout(15_000), redirect: 'follow', headers: { 'user-agent': 'matlao-outside-check' } });
    return { status: r.status, body: await r.json().catch(() => null) };
  } catch { return { status: 0, body: null }; }
}

const answer = (status) => status ? `answered ${status}` : 'did not answer';
/** What is wrong with one site, in plain sentences. An empty list means all is well. */
export async function faultsOf(site, fetcher, newest, now = Date.now()) {
  const [home, ready, watch] = await Promise.all(['/', '/api/health/ready', '/api/health/watch'].map((path) => read(fetcher, site.origin + path)));
  const faults = [];
  if (home.status !== 200) faults.push(`${site.name}: the home page ${answer(home.status)}.`);
  if (ready.status !== 200 || ready.body?.status !== 'ready') faults.push(`${site.name}: the API is not ready (it ${answer(ready.status)}).`);
  // The rest only means something while the site is up. 404: a release from before M-172.
  if (faults.length || watch.status === 404) { /* nothing more to say */ }
  else if (watch.status !== 200 || !['ok', 'attention', 'not_watching'].includes(watch.body?.status)) faults.push(`${site.name}: its own watch cannot be read.`);
  else if (watch.body.status === 'not_watching') faults.push(`${site.name}: its own watch has stopped.`);
  else if (watch.body.unheard === true) faults.push(`${site.name}: something is wrong and the alert reached nobody. Look in Admin › Alerts.`);
  if (!faults.length && site.follows && newest && ready.body.revision !== newest.sha && now - Date.parse(newest.at) > RELEASE_MINUTES * 60_000)
    faults.push(`${site.name}: runs ${String(ready.body.revision).slice(0, 7)}, but ${newest.sha.slice(0, 7)} has been ready for release for over ${RELEASE_MINUTES} minutes.`);
  return faults;
}

/** Looks twice, 20 seconds apart, so that a release that is just restarting is not a fault. */
export async function look(fetcher, newest, wait = (ms) => new Promise((done) => setTimeout(done, ms))) {
  const all = async () => (await Promise.all(SITES.map((site) => faultsOf(site, fetcher, newest)))).flat();
  if (!(await all()).length) return [];
  await wait(20_000);
  return all();
}

/** The newest commit of main whose build finished green, and when it did. */
async function newestGreen(github) {
  const found = await github('GET', '/actions/workflows/verify.yml/runs?branch=main&event=push&status=success&per_page=1');
  const run = found.workflow_runs?.[0];
  return run ? { sha: run.head_sha, at: run.updated_at } : null;
}

/** What to do with the one open issue. Says something only when the news changed. */
export function plan(issue, faults) {
  const list = faults.map((fault) => `- ${fault}`).join('\n');
  const body = `The check from outside found:\n\n${list}\n\nWhat to do: [Incident and recovery](../blob/main/docs/knowledge/INCIDENT_AND_RECOVERY.md). This issue closes by itself when all is well again.`;
  if (!faults.length) return issue ? { do: 'close', comment: 'All is well again.' } : { do: 'nothing' };
  if (!issue) return { do: 'open', body };
  return issue.body === body ? { do: 'nothing' } : { do: 'update', body, comment: `It changed:\n\n${list}` };
}

async function main() {
  const repo = process.env.GITHUB_REPOSITORY, token = process.env.GH_TOKEN, owner = process.env.ALERT_ASSIGNEE;
  const github = async (method, path, body) => {
    const r = await fetch(`https://api.github.com/repos/${repo}${path}`, { method, signal: AbortSignal.timeout(20_000), body: body && JSON.stringify(body),
      headers: { accept: 'application/vnd.github+json', ...(token ? { authorization: `Bearer ${token}` } : {}) } });
    if (!r.ok) throw new Error(`GitHub answered ${r.status} to ${method} ${path.split('?')[0]}`);
    return r.json();
  };
  const newest = repo ? await newestGreen(github).catch(() => null) : null;
  const faults = await look(fetch, newest);
  console.log(faults.length ? faults.join('\n') : 'All is well.');
  if (!process.argv.includes('--tell')) { process.exitCode = faults.length ? 1 : 0; return; }
  // Only an issue the workflow itself opened: anyone may open one with this title.
  const open = (await github('GET', `/issues?state=open&labels=${LABEL}&per_page=20`)).find((i) => i.title === TITLE && i.user?.login === 'github-actions[bot]') ?? null;
  const next = plan(open, faults);
  if (next.do === 'open') await github('POST', '/issues', { title: TITLE, body: next.body, labels: [LABEL], assignees: owner ? [owner] : [] });
  if (next.do === 'update') await github('PATCH', `/issues/${open.number}`, { body: next.body });
  if (next.comment) await github('POST', `/issues/${open.number}/comments`, { body: next.comment });
  if (next.do === 'close') await github('PATCH', `/issues/${open.number}`, { state: 'closed', state_reason: 'completed' });
  const topic = process.env.ALERT_PHONE_TOPIC;
  if (topic && next.do !== 'nothing') {
    if (!/^[-_A-Za-z0-9]{20,64}$/.test(topic)) throw new Error('ALERT_PHONE_TOPIC is not a topic name of 20 to 64 characters.');
    const r = await fetch(`https://ntfy.sh/${topic}`, { method: 'POST', signal: AbortSignal.timeout(10_000), body: faults.join('\n') || 'All is well again.',
      headers: { Title: faults.length ? 'Matlao needs attention' : 'Matlao is well again', Priority: faults.length ? 'high' : 'default' } });
    if (!r.ok) throw new Error(`The phone message was refused (${r.status}).`);
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
