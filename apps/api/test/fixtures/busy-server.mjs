// A server that announces 2 seconds and computes for 4 when asked to. Used by keep-alive.test.ts.
import http from 'node:http';
import { outwaitClients } from '../../dist/keep-alive.js';

const server = http.createServer((request, response) => {
  if (request.url === '/busy') { const end = Date.now() + 4000; while (Date.now() < end); }
  response.end('ok');
});
server.keepAliveTimeout = 2000;
if (!process.env.WITHOUT_GRACE) outwaitClients(server);
server.listen(0, '127.0.0.1', () => process.send(server.address().port));
