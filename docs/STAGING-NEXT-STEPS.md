# Matlao staging: infrastructure and acceptance

Updated 9 December 2026 after the owner's latest Cursor reports. **Frontend work
is excluded from this task.** Use the accepted running images to qualify the
existing staging deployment. The completed shell change does not need deployment
for this work.

## 1. Start from the recorded state

Read [the setup record](STAGING-SETUP-RECORD-2026-12-09.md) for the precise resource
identities, protected file locations, evidence boundaries and rollback pairs.
Read [CURSOR-HANDOFF.md](CURSOR-HANDOFF.md) for the execution instruction.

The independently checked GitHub head before this documentation update was
890802bbf6e42adb9eb208d1a4b98c655c6846df; its
[CI run 48356794656](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48356794656)
passed verify and both container jobs. Publication was skipped. These are source
checks, not proof that an image was published or deployed.

The latest host/provider observations are **operator-reported**, not live checks
performed by this documentation change:

- Staging host: ubuntu@49.12.212.170. Project: matlao. Web source b9b44bf;
  API/worker source bddf1a9. Database volume: matlao_postgres_data.
- The private matlao-api alias works. Do not restore the ambiguous shared api
  name or recreate the network to repeat an already completed routing test.
- AccessLobby client matlao-staging is active. Real public sign-in is unaccepted.
- Cloudflare's stored staging record points at 164.132.87.74. Zone SSL mode is
  Full. The last public result was 525; the intended origin showed Traefik's
  default certificate. There is no established DNS-01 resolver.
- Zero Trust Free was activated with the owner's authorization. Team:
  tight-boat-a90d. No staging Access application is yet recorded.
- Private bucket matlao-staging-media in eu-central-003 and its runtime key exist.
  The five B2 values were loaded into the protected environment; API/worker were
  recreated with the same image. CORS was configured. Real storage use is untested.
- Production and neighboring applications have not been changed for this work.

Do not recreate these resources because an older handoff calls them missing.
Preserve local work, then fetch/fast-forward the branch if possible. A newer
repository commit does not change the running API's reported source revision.

## 2. Preserve configuration and maintain the owner's record

Before changing ingress or credentials, take timestamped, protected copies of the
current environment, Compose overrides and relevant router configuration. Record
DNS record IDs/content/proxy state, relevant rules and their precedence, and
current image digests. Never print an expanded Compose configuration or an entire
environment containing secrets into logs or chat.

Keep the readable operational record separate from credentials. The existing
Windows Markdown reportedly contains the B2 secret. Retain the credential in the
protected env/vault location, redact it from the readable record, and restrict
access to the secret file. Do not upload or commit either original secret-bearing
file. This report alone does not prove compromise; investigate custody before
claiming a leak or requiring rotation.

Update the repository record as work progresses with timestamp, operator,
configuration metadata, actual result and evidence location. Record new Access
application/policy/AUD or tunnel IDs, certificate fingerprint/expiry if used, B2
capabilities/lifecycle, accepted journeys, backup and rollback. Store private keys,
API tokens, authentication encryption keys and signed URLs only in protected
storage. The general record stores their locations, never their values.

## 3. Establish one protected staging ingress

### Decision: use the already activated Cloudflare Access service

AccessLobby remains Matlao's application identity authority. Cloudflare Access is
an additional staging restriction for named testers. Continue the owner's approved
setup without asking to activate the Free plan again. Reuse Cursor's authenticated
provider sessions where still available; another agent's browser is not assumed
to share those sessions.

Create an Access application for **staging.matlao.com, all paths**, allowing only
the intended testing identities. Use known approved tester identities; ask for an
exact missing identity only if it cannot be established. Do not substitute an
Everyone rule or unrestricted email domain. Preserve the chosen policy and session
settings in the operational record.

A normal top-level GET callback can retain the Access authorization cookie.
Use compatible cookie settings (None or Lax, not Strict), enable HttpOnly where
compatible, and test the actual round trip. Preserve the full callback query,
Matlao's state/nonce/PKCE checks and its host-only application cookies. Do not add
a blanket public bypass for /api/auth/callback or /api/auth/login.

### Choose the supported origin enforcement path once

An edge Access application alone does not protect a still-public origin. Inspect
the installed Matlao ingress before choosing one of these paths:

| Available capability | Execute |
| --- | --- |
| An established, maintained Access JWT verifier can be attached only to the Matlao route | Retain the existing Traefik ingress; require verified Access authorization on every public Matlao path, then finish the exact-host certificate and DNS repair below. |
| No such verifier is available in the installed stack | Use an isolated Matlao cloudflared tunnel with Protect with Access enabled, connected to the private web service. Disable/remove only the direct public Matlao Traefik route before publishing the tunnel hostname. |

Do not assume ordinary Dokploy Traefik includes the documented JWT middleware:
that middleware is a Traefik Hub feature. Do not install an unreviewed plugin or
replace this requirement with checking that an email/JWT header is present.
A verifier must check signature, exact team issuer, exact application audience,
expiry and not-before, with supported signing-key rotation. Missing or invalid
authorization fails closed before requests reach Matlao.

For the tunnel path, use a maintained cloudflared release pinned to its verified
image digest and only Matlao's private network. Read back the effective Access
configuration: originRequest.access.required=true, teamName=tight-boat-a90d,
and the exact application audTag. Keep the tunnel credential protected. Preserve
the public hostname, HTTPS scheme as seen by the application, callback query and
existing private matlao-api routing. Use one exact-host ingress and a deny/catch-all
fallback. Check container and proxy timeouts against the existing app operations.

A tunnel publishes the hostname through its tunnel CNAME, **not an A record to
49.12.212.170**. Its encrypted outbound connection reaches the same staging host.
The prepared Origin CA certificate is not required for a private same-host HTTP
hop through that tunnel. Record this explicit change of ingress model; do not
leave both public paths active. Preserve the existing private key without
regenerating it merely because that route no longer needs it.

### If retaining the existing public Traefik origin

1. Read the current stored A/AAAA/CNAME records and any hostname-specific origin
   overrides. Public Cloudflare IP answers do not expose the configured origin.
2. Confirm the scoped Access origin verifier is active before making the hostname
   reachable. Keep unrelated host routes, shared proxy trust and firewall intact.
3. Inspect /etc/matlao/origin-tls/staging.matlao.com.crt if present. The report proves
   that a private key and CSR were prepared; it does not establish issuance or
   installation. If needed, issue an exact-host Origin CA certificate using the
   existing CSR/server-held key. Remove any default apex/wildcard names.
4. Verify SAN, issuer/chain, expiry and certificate/public-key match against the
   existing key. Print only public certificate metadata or fingerprints. Install
   through the supported scoped proxy configuration and record the renewal owner.
5. Apply Full (strict) to **staging.matlao.com only**, using a Configuration Rule
   matching that hostname with SSL setting strict. Inspect precedence. The zone is
   currently Full; do not change the whole zone before its other origins qualify.
6. Point the proxied staging record at 49.12.212.170 and resolve conflicting
   hostname records/overrides. Preserve both headless shop records and AccessLobby.

Full mode accepts self-signed certificates. Since the stored record targets a
different host, a default certificate on 49.12.212.170 is not by itself a diagnosis
of the public 525. Correct the observed configuration defects, then verify the
actual connection. Do not repeatedly retry HTTP-01 without new evidence.

Origin CA is trusted by Cloudflare, not ordinary direct browsers. Test the origin
with the appropriate CA trust and SNI; curl -k is not certificate acceptance. Also
verify the public browser certificate chain. A certificate and TLS encryption do
not themselves enforce tester access.

### Why the suggested simple tester-IP rule is not the default

Traefik's default IPAllowList evaluates the immediate peer, normally a Cloudflare
edge when proxied. Reading X-Forwarded-For instead requires a proven trusted proxy
chain. Cloudflare source ranges and visitor headers do not prove that a request
passed through this zone's Access policy. Shared global Authenticated Origin Pulls
also do not establish zone identity. Changes to entrypoint forwarded-header trust
are shared/static, not just Matlao-route configuration.

Do not enable forwardedHeaders.insecure or guess an XFF depth. A documented stable
IP restriction with authenticated origin traffic may be an alternative if the
owner later selects it; it is not needed to proceed with the approved Access setup.

### Ingress acceptance

Record public-hostname and origin-boundary tests separately:

- Through the public hostname: approved tester admitted; unapproved person denied;
  actual AccessLobby callback preserves its query and succeeds; interrupted/expired
  Access sessions recover predictably without disabling checks.
- At the origin verifier directly, preserving Host/SNI and avoiding the edge:
  missing, forged, expired and wrong-audience authorization is denied, and forged
  CF-Connecting-IP/XFF grants no access. For Tunnel, use a controlled local connector
  test where no public origin route exists. Cloudflare may replace a supplied
  assertion at its edge, so a fake header sent to the edge is not this test.
- Separately verify direct origin requests cannot bypass the gate. For a tunnel,
  the old public Matlao route must not serve the application.
- AccessLobby and both headless shops remain available with their previous behavior.

Use an approved tester/service access method for command-line smoke checks. A
blocked unauthenticated smoke request can be the expected gate behavior, not an
excuse to disable it. Keep internal readiness and public journey evidence separate.

## 4. Complete identity as soon as ingress works

Authentication does not depend on B2. Preserve the active client and its exact
callback/logout URLs from the setup record; do not repeat request, DNS proof,
review or activation. Public AuthCode + PKCE S256 requires no client secret.

Through https://staging.matlao.com, demonstrate:

1. An existing verified person completes AccessLobby exchange/admission and receives
   their local personal Free account, authenticated /api/auth/me and secure session.
2. A second independent verified identity receives a distinct local account; repeated
   login for the first issuer/subject does not create duplicates.
3. A legitimate CSRF-protected mutation succeeds; foreign-session/resource requests
   fail. Local logout invalidates the session. Denial, expiry and provider revocation
   behave according to the implemented contract.
4. An API restart preserves valid sessions with the same database/encryption key.
   Current sessions last at most one hour or the shorter provider capability lifetime;
   do not promise seamless refresh.
5. A genuinely new person registers from Matlao and proves email control through the
   supported AccessLobby flow, then completes a fresh code exchange and local admission.

The earlier realm had verification disabled. Activation does not prove registration,
SMTP or verification works. Do not set email_verified manually, weaken Matlao's check,
or toggle shared realm behavior as a shortcut. Resolve missing capability through
AccessLobby's approved contract and regression checks. Operator-assisted genuine
verification may qualify an explicitly supervised staff beta; it is not self-service
signup acceptance. Record that distinction instead of blocking independent tests.

## 5. Qualify the existing B2 configuration

### Read the actual key capabilities before changing anything

The key is reported bucket-restricted and labeled Read and Write in the console.
Those facts alone do not prove whether it can administer bucket settings. Official
Backblaze pages differ: older S3 guidance says writeBuckets cannot be bucket-scoped,
while newer application-key/v4 documentation permits or illustrates it. Inspect the
live capability list instead of asserting either interpretation.

Inside the existing API container, read its current credentials in memory and call
GET https://api.backblazeb2.com/b2api/v4/b2_authorize_account. Print only:

- apiInfo.storageApi.allowed.buckets
- apiInfo.storageApi.allowed.capabilities
- apiInfo.storageApi.allowed.namePrefix
- applicationKeyExpirationTimestamp
- apiInfo.storageApi.s3ApiUrl

Never print the full authorization response: it contains a bearer token. Avoid
request/error-object logging and shell-expanded credentials. Record whether the
restriction is exactly the intended bucket, with no unexpected prefix or expiry.

Matlao currently performs object Put/Head/Copy/Get/Delete and does not list buckets.
Missing listAllBucketNames alone is therefore not a reason to replace the key or
broaden visibility. Use actual object operations as the compatibility test. The current name-based object paths need readFiles/writeFiles; permanent version
cleanup additionally needs deleteFiles on the credential assigned to cleanup.
Grant only capabilities justified by the accepted application/cleanup workload. If unnecessary bucket/key administration is present,
create a narrower key through the supported capability API, verify it, switch the
protected environment, then revoke the old key. Keep an explicit replacement and
rollback sequence; do not revoke the working credential first.

### Read back bucket settings and exercise the application's operations

Use an operator credential for bucket administration and metadata that the runtime
key cannot read. Confirm private access, encryption, Object Lock setting, CORS and
lifecycle without changing them merely to test permission.

The existing S3 CORS file is [ops/b2-cors.staging.json](../ops/b2-cors.staging.json):
exact origin https://staging.matlao.com; methods PUT, GET, HEAD; content-type header.
OPTIONS is the browser preflight, not an S3 AllowedMethod. Browser JavaScript must
not set Content-Length; preserve the server's signed length and HeadObject checks.
CORS permits browser use and is not object authorization.

Use the running application's SDK/configuration and unique disposable object keys.
Keep exact keys/version IDs for cleanup. Test Put, Head, application-style Copy
(including replacement metadata), Get with byte/hash comparison, and Delete. Do
not use ListBuckets as a required smoke check or touch existing user objects.

A delete without VersionId creates a delete marker in B2. A 404 does not prove bytes
were reclaimed. Remove only the known diagnostic versions, and inspect the intended
incoming-only lifecycle rule. A comment in code is not evidence that the rule exists.
Record unresolved lifecycle/retention work; do not apply sweeping deletion rules to
originals or rendered media during this task.

Then use a real admitted browser for image and qualifying narration upload:
preflight -> signed PUT -> completion -> immutable original copy -> worker decode
and rendition -> owner-authorized read. Verify permitted-origin CORS, absence of a
matching allow-origin for an unapproved origin, private unsigned reads denied and
tampered/expired signed URLs rejected. Do not log signed URLs or full recordings.

Readiness checks migrations/database; /auth/me media capability checks whether five
variables are nonempty. Neither establishes storage or processing success. Inspect
blocked job counts/IDs after configuration changes: the worker claims pending and
expired-running jobs, not blocked jobs. If any blocked work exists, review and retry
only the affected jobs after storage qualification; do not mass-reset queues.

## 6. Complete one real publishing and enquiry journey

After real login, grant the intended staff identity through
scripts/grant-review-role.mjs with an audit reference and protected migrator access.
Verify normal members cannot grant themselves review privileges.

Approve a small, reviewed set of genuine fine localities sufficient for the first
cohort. The empty catalogue is a real blocker; a full global import is not needed
for staging acceptance. Do not relabel countries, regions or large cities as areas.

Using actual accounts and the existing application:

- Create/reuse an image and narration from the account library; publish a post with
  its collection/domain/fine locality through the current human review path.
- Reviewer supplies a faithful public transcript and at least 300 source-grounded
  useful article words, records the required attestations, publishes and triggers
  the owner notification. Do not invent context to meet the article minimum.
- A second independent person sees the published post from a different session/device.
  Owner context and private narration stay absent from unauthorized responses.
- That second person cannot complete/read the first person's private library assets.
  Explicit per-use consent is respected when private audio is deliberately reused.
- A legitimate illustrated member offering receives a stored enquiry and reply.
  An unrelated third identity cannot read that conversation.
- A report reaches the staff queue and receives an audited resolution. Restarting
  application processes does not lose these records or duplicate publication.

This qualifies the human-reviewed foundation only. It does not enable automatic
transcription/AI publication, public SEO indexing, subscriptions, organization
publishing, following, official checkout, FLAIROC or paid discovery.

## 7. Prove recovery and record the next release decision

After real test records exist, take an encrypted off-host populated database backup,
retrieve it and restore into a disposable environment. Verify sample ownership,
posts, enquiries, audit and media-reference relationships. Separately prove recovery
or availability of referenced private media, restricted database roles, authentication
encryption key and route/configuration. Use protected access for secrets throughout.

The supplied backup.sh creates a local custom-format dump and checksum.
restore-check.sh uses --network none and --no-owner/--no-acl, then counts a few tables.
It does not by itself establish role/media/key or behavioral recovery. Record
retention, responsible operator, acceptable data-loss window and measured recovery
time. Never restore the earlier empty dump over newer accounts or media references.

Keep current images, a timestamped compatible configuration snapshot and the database
volume. The old web 86724e artifact requires its old fixed-IP override; its environment
predates later identity/storage settings. It is a historical fallback, not the first
rollback choice. Preserve AUTH_ENCRYPTION_KEY; never add -v to compose down.

Production 49.13.152.39 remains a separate qualification. It needs approved identity,
its own app configuration, credentials/storage, trusted ingress, recovery and real
journeys. The staging-local registry address 127.0.0.1:5000 does not resolve to the same
registry from production. Transfer accepted immutable artifacts through an authorized
registry/artifact path and verify their digests. Do not deploy frontend changes in
this task or claim the full commercial launch from staging acceptance.

## 8. Required report

Report exact component source/digests, configuration/record links, chosen ingress,
actual identity outcomes, capability readback, browser/media/worker results,
publication/enquiry/privacy checks, recovery evidence and exact rollback pairing.
Use PASS, FAIL, BLOCKED or NOT RUN. Separate operator reports, independent checks,
configured resources and accepted user journeys. Stop repeating provisioning steps
that have already succeeded; fix the next observed blocker.

## Primary references

- [Cloudflare Full mode](https://developers.cloudflare.com/ssl/origin-configuration/ssl-modes/full/)
- [Cloudflare Access cookies](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/)
- [Validate Access JWTs](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)
- [Cloudflare visitor-header trust](https://developers.cloudflare.com/fundamentals/reference/http-headers/)
- [Cloudflare Tunnel origin/Access parameters](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/origin-parameters/)
- [Cloudflare Configuration Rule SSL setting](https://developers.cloudflare.com/rules/configuration-rules/settings/)
- [Cloudflare Origin CA](https://developers.cloudflare.com/ssl/origin-configuration/origin-ca/)
- [Traefik IPAllowList](https://doc.traefik.io/traefik/reference/routing-configuration/http/middlewares/ipallowlist/)
- [Traefik JWT availability](https://doc.traefik.io/traefik/reference/routing-configuration/http/middlewares/jwt/)
- [Backblaze application keys, September 2026](https://www.backblaze.com/docs/cloud-storage-application-keys)
- [Backblaze S3 access-control mapping, November 2026](https://www.backblaze.com/docs/cloud-storage-map-iam-policies-and-s3-acls-to-backblaze-b2-access-controls)
- [Backblaze v4 authorization response](https://www.backblaze.com/apidocs/b2-authorize-account)
- [Backblaze older S3 key guidance](https://www.backblaze.com/docs/cloud-storage-s3-compatible-app-keys)
- [Backblaze S3 deletion/version behavior](https://www.backblaze.com/apidocs/s3-delete-object)
- [S3 CORSRule schema](https://docs.aws.amazon.com/AmazonS3/latest/API/API_CORSRule.html)
- [Fetch forbidden request headers](https://fetch.spec.whatwg.org/#forbidden-request-header)
