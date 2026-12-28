// Used by keep-alive.test.ts. Announces 1 second; computes for 3 or answers after 1 when asked to.
import http from 'node:http';
import { outwaitClients } from '../../dist/keep-alive.js';

const server = http.createServer((request, response) => {
  if (request.url === '/busy') { const end = Date.now() + 3000; while (Date.now() < end); }
  if (request.url === '/slow') { setTimeout(() => response.end('ok'), 1000); return; }
  response.end('ok');
});
server.keepAliveTimeout = 1000;
if (!process.env.WITHOUT_GRACE) outwaitClients(server);
process.on('SIGTERM', () => server.close(() => process.exit(0)));
server.listen(0, '127.0.0.1', () => process.send(server.address().port));
