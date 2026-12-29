// A request on an idle connection survives an API that was busy for a moment (M-199).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function start() {
  const child = fork(fileURLToPath(new URL('./fixtures/busy-server.mjs', import.meta.url)));
  const port = await new Promise<number>((resolve) => child.once('message', (value) => resolve(Number(value))));
  // As the web server's proxy: it keeps connections, and with a time of its own it ignores the one announced.
  const agent = new http.Agent({ keepAlive: true });
  agent.keepSocketAlive = (socket) => { socket.setKeepAlive(true); socket.ref(); return true; };
  const get = (path: string, use: http.Agent | false = agent) => new Promise<{ status?: number; again: boolean }>((resolve, reject) => {
    const request = http.get({ host: '127.0.0.1', port, path, agent: use }, (answer) => { answer.resume(); answer.on('end', () => resolve({ status: answer.statusCode, again: request.reusedSocket })); });
    request.on('error', reject);
  });
  return { child, get, stop: () => { agent.destroy(); child.kill('SIGKILL'); } };
}

test('an API that was busy answers what arrived meanwhile instead of closing the connection', async () => {
  const { get, stop } = await start();
  try {
    await get('/');
    await pause(1200);
    const busy = get('/busy', false);
    await pause(200);
    assert.deepEqual(await get('/'), { status: 200, again: true });
    await busy;
  } finally { stop(); }
});

test('an idle connection is still there long after the announced time', async () => {
  const { get, stop } = await start();
  try {
    await get('/');
    await pause(3500);
    assert.deepEqual(await get('/'), { status: 200, again: true });
  } finally { stop(); }
});

test('a stopping API does not wait for kept connections', async () => {
  const { child, get, stop } = await start();
  try {
    await get('/');
    const last = get('/slow');
    await pause(300);
    const asked = Date.now();
    const exit = new Promise<number | null>((resolve) => child.once('exit', resolve));
    child.kill('SIGTERM');
    assert.equal((await last).status, 200, 'the request in hand is finished');
    assert.equal(await exit, 0);
    assert.ok(Date.now() - asked < 5000);
  } finally { stop(); }
});
