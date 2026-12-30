// Loaded before the web server (ops/Dockerfile.web). Idle connections stay open for 95 seconds, so
// that the proxy in front never uses one that Next.js is just closing (M-199). Without this file a
// release would wait for them: a connection that is busy when the server is told to stop stays open
// that long after its answer. From the stop signal on, each one closes as soon as its answer is out.
import http from 'node:http';

const servers = new Set();
const listen = http.Server.prototype.listen;
http.Server.prototype.listen = function (...args) {
  servers.add(this);
  return listen.apply(this, args);
};

for (const [signal, code] of [['SIGTERM', 143], ['SIGINT', 130]]) {
  process.on(signal, () => {
    for (const server of servers) { server.keepAliveTimeout = 1; server.keepAliveTimeoutBuffer = 0; }
    // Next.js finishes the requests and ends the program. Before it listens to the signal, nobody else would.
    if (process.listenerCount(signal) === 1) process.exit(code);
  });
}
