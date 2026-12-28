// A request on an idle connection survives an API that was busy for a moment (M-199).
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('an API that was busy answers what arrived meanwhile instead of closing the connection', async () => {
  const child = fork(fileURLToPath(new URL('./fixtures/busy-server.mjs', import.meta.url)));
  const agent = new http.Agent({ keepAlive: true });
  const get = (port: number, path: string, use: http.Agent | false = agent) => new Promise<number | undefined>((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path, agent: use }, (answer) => { answer.resume(); answer.on('end', () => resolve(answer.statusCode)); }).on('error', reject);
  });
  try {
    const port = await new Promise<number>((resolve) => child.once('message', (value) => resolve(Number(value))));
    await get(port, '/');
    // The server announces 2 seconds, so the client may use the connection again for one.
    await new Promise((resolve) => setTimeout(resolve, 500));
    const busy = get(port, '/busy', false);
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(await get(port, '/'), 200);
    await busy;
  } finally {
    agent.destroy();
    child.kill();
  }
});
