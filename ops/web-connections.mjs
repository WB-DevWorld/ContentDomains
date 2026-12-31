// Loaded before the web server (ops/Dockerfile.web). Idle connections stay open for 95 seconds, so
// that the proxy in front never uses one that Next.js is just closing (M-199). Without this file a
// release would wait for them: a connection that is busy when the server is told to stop stays open
// that long after its answer. From the stop signal on, each one closes as soon as its answer is out.
import http from 'node:http';

const servers = new Set();
const listen = http.Server.prototype.listen;
http.Server.prototype.listen = function (...args) {
  servers.add(this);
  if (servers.size === 1) openInside(this);
  return listen.apply(this, args);
};

// A visitor's page is made by a request that the server sends to itself (M-229, apps/web/src/app/first-view).
// From the stop signal on the server takes no new connection, so that request has a door of its own, on this
// machine only. It stays open until the program ends, and never keeps the program running.
function openInside(server) {
  const inside = http.createServer((request, response) => server.emit('request', request, response));
  inside.on('error', () => {}); // The page then uses the ordinary door.
  listen.call(inside, 0, '127.0.0.1', () => { globalThis.matlaoInnerPort = inside.address().port; });
  inside.unref();
}

for (const [signal, code] of [['SIGTERM', 143], ['SIGINT', 130]]) {
  process.on(signal, () => {
    for (const server of servers) { server.keepAliveTimeout = 1; server.keepAliveTimeoutBuffer = 0; }
    // Next.js finishes the requests and ends the program. Before it listens to the signal, nobody else would.
    if (process.listenerCount(signal) === 1) process.exit(code);
  });
}
