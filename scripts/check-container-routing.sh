#!/usr/bin/env bash
# Exercise the real standalone web image against disposable Docker DNS fixtures.
# No host ports, real application networks, credentials, or databases are used.
set -euo pipefail

if [ "$#" -ne 1 ] || [ -z "$1" ] || [[ "$1" == -* ]]; then
  printf '%s\n' 'Usage: scripts/check-container-routing.sh <locally-built-web-image>' >&2
  exit 2
fi
command -v docker >/dev/null || { printf '%s\n' 'Docker is required for the routing acceptance check.' >&2; exit 2; }
web_image=$1
docker image inspect "$web_image" >/dev/null

fixture_id="matlao-routing-$(date +%s)-$$-${RANDOM}"
private_network="${fixture_id}-private"
shared_network="${fixture_id}-shared"
web_container="${fixture_id}-web"
unrelated_container="${fixture_id}-unrelated"
api_before="${fixture_id}-before"
api_after="${fixture_id}-after"

cleanup() {
  local result=$?
  trap - EXIT
  if [ "$result" -ne 0 ]; then
    printf '%s\n' 'Routing fixture failed. Bounded standalone-web logs follow:' >&2
    docker logs --tail 25 "$web_container" >&2 2>/dev/null || true
  fi
  for fixture_container in "$web_container" "$api_before" "$api_after" "$unrelated_container"; do
    if docker container inspect "$fixture_container" >/dev/null 2>&1; then
      if ! docker rm --force "$fixture_container" >/dev/null; then result=1; fi
    fi
  done
  for fixture_network in "$private_network" "$shared_network"; do
    if docker network inspect "$fixture_network" >/dev/null 2>&1; then
      if ! docker network rm "$fixture_network" >/dev/null; then result=1; fi
    fi
  done
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

docker network create --internal --label "matlao.routing-fixture=$fixture_id" "$private_network" >/dev/null
docker network create --internal --label "matlao.routing-fixture=$fixture_id" "$shared_network" >/dev/null

server_js='
const http = require("node:http");
let proxyRequests = 0;
http.createServer((request, response) => {
  if (request.url.startsWith("/api/")) proxyRequests++;
  response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
  response.end(JSON.stringify({ identity: process.env.FIXTURE_ID, instance: process.env.FIXTURE_INSTANCE, proxyRequests }));
}).listen(3001, "0.0.0.0");
'

start_endpoint() {
  docker run --detach --name "$1" --label "matlao.routing-fixture=$fixture_id" \
    --network "$2" --network-alias "$3" --memory 128m --cpus 0.5 \
    --env "FIXTURE_ID=$4" --env "FIXTURE_INSTANCE=$5" \
    --entrypoint node "$web_image" -e "$server_js" >/dev/null
}

probe_js='
(async () => {
  let lastError;
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const response = await fetch(process.argv[1], { signal: AbortSignal.timeout(1500) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result = await response.json();
      if (result.identity !== process.argv[2] || result.instance !== process.argv[3]) {
        console.error("The web request reached the wrong API identity or old API instance.");
        process.exit(1);
      }
      return;
    } catch (error) { lastError = error.message; }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  console.error(`Routing fixture did not become ready: ${lastError}`);
  process.exit(1);
})().catch(error => { console.error(error.message); process.exit(1); });
'

check_response() {
  docker exec "$1" node -e "$probe_js" "$2" "$3" "$4"
}

# The generic `api` name is deliberately valid on the shared network and belongs
# to another application. A web build still pointing at it must fail this test.
start_endpoint "$unrelated_container" "$shared_network" api unrelated unchanged
start_endpoint "$api_before" "$private_network" matlao-api matlao before
docker run --detach --name "$web_container" --label "matlao.routing-fixture=$fixture_id" \
  --network "$private_network" --memory 768m --cpus 1 "$web_image" >/dev/null
docker network connect "$shared_network" "$web_container"

unrelated_ip=$(docker inspect --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$unrelated_container")
docker exec "$web_container" node -e '
const dns = require("node:dns").promises;
dns.lookup("api", { all: true }).then(addresses => {
  if (!addresses.some(entry => entry.address === process.argv[1])) throw new Error("The unrelated shared-network API fixture is not visible.");
}).catch(error => { console.error(error.message); process.exit(1); });
' "$unrelated_ip"

check_response "$web_container" http://127.0.0.1:3000/api/health/ready matlao before

# Starting the replacement while the original owns its address guarantees a
# different IP without static subnets or host-network changes. Remove the old
# endpoint before asking the same running web process to use the alias again.
old_ip=$(docker inspect --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$api_before")
start_endpoint "$api_after" "$private_network" matlao-api matlao after
new_ip=$(docker inspect --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$api_after")
if [ -z "$old_ip" ] || [ -z "$new_ip" ] || [ "$old_ip" = "$new_ip" ]; then
  printf '%s\n' 'The API replacement fixture did not receive a different address.' >&2
  exit 1
fi
check_response "$api_after" http://127.0.0.1:3001/api/health/ready matlao after
docker rm --force "$api_before" >/dev/null
check_response "$web_container" http://127.0.0.1:3000/api/health/ready matlao after

docker exec "$unrelated_container" node -e '
fetch("http://127.0.0.1:3001/__stats", { signal: AbortSignal.timeout(1500) })
  .then(response => response.json())
  .then(result => { if (result.proxyRequests !== 0) throw new Error("An API request leaked to the unrelated application."); })
  .catch(error => { console.error(error.message); process.exit(1); });
'
printf '%s\n' 'Routing accepted: correct API before and after IP replacement; unrelated API received zero proxied requests.'
