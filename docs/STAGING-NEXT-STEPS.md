# Continue Matlao from the current staging state

Updated 9 December 2026 after the owner supplied Cursor's routing-repair and
AccessLobby-activation reports. Preserve the existing staging database, other
host applications and identity service. Production has not been accepted.

## 1. Current evidence and its limits

The host observations below are operator-supplied. This documentation update did
not repeat them or change either server. The later activation result supersedes
the earlier paragraphs saying that Matlao has no registered client.

| Item | Latest reported result |
| --- | --- |
| Staging | ubuntu@49.12.212.170, existing project matlao |
| Web source | b9b44bf5c1d672ef138a686cdf19575140984f56 |
| Web manifest | 127.0.0.1:5000/matlao-web@sha256:927eadbd0e20d3ac4d02bd414ab2311f7b5953a6c8d7a6417735b5a6aba36287 |
| Web image ID | sha256:0df7e1860e5ff313fc1e15b6ae62d74cca7878ad91addcd6f36ec9fe49e7f433 |
| API/worker source | bddf1a900a6121f10f6a39c6b44415061f20fcfc; intentionally unchanged |
| API manifest | 127.0.0.1:5000/matlao-api@sha256:e647224beb1df0404566a31ef53465ac6a93e3e5dd0dbb7765bea29228021032 |
| API image ID | sha256:70293751da95432cf5e7d2804fd18a2b5a3787be9f2342af9a4f3c1891fcc5f2 |
| PostgreSQL | postgres@sha256:1eff563f6c868b9b433566e9f3cf6e5c79fbd3b95bf70ec7277d376cdbfc50d7 |
| Database | matlao_postgres_data; migrations 0001_foundation through 0005_review |
| Private routing | PASS: baked matlao-api alias; actual API address changed and the same web container recovered it |
| Public staging | BLOCKED: Cloudflare 525; origin presented the default Traefik certificate |
| AccessLobby application | ACTIVE: DNS proof, independent review and private activation completed |
| Login initiation | 303 to AccessLobby with client matlao-staging and PKCE S256 |
| Actual signup/callback/session | NOT RUN successfully through staging; HTTPS still blocks completion |
| B2/media journeys | BLOCKED: private storage not provisioned |
| Frontend update | NOT RUN; the owner has not given Cursor the previous staging-plus-v7 prompt and has now supplied v8 |
| Production | 49.13.152.39 inspected only; no Matlao deployment or qualified production identity environment |
| Neighboring applications | AccessLobby API and staging-headless.matlao.com still answer 200; shops unchanged |

GitHub separately records successful CI for the routing source in
[run 48329983284](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48329983284).
The branch subsequently advanced to v7 reference adoption commit
6a742d76fc5a90dff017ea19e92d6e2a9af81775, with successful
[run 48337133430](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48337133430).
Both runs skipped registry publication. The retained prototype reference does
not update apps/web or replace a running artifact. Fetch the latest branch and
preserve local changes; do not assume the earlier report's branch head is current.

The subsequent handoff/CORS correction at 2672ca0586cb75c1dc1b1141c4c9a88584ce3795
also passed [run 48343666858](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48343666858).
V8 now supersedes v7 as the frontend reference. Read PROTOTYPE-V8-INTEGRATION.md
and use references/prototypes/v8. This updates the implementation target, not
the reported staging artifacts or completed AccessLobby activation.

### Existing recovery evidence

The initial empty-schema backup matlao-20261209T144019Z.dump had SHA256
2f4ccd7dd4fcfb1d4f3a7e6cdc76ded21322090a11fc57310be8ea01af1a3519.
The operator reported matching checksums after transfer and a roughly two-second
disposable restore showing five migrations, zero accounts and zero posts.
It is not populated or media recovery evidence, is not in encrypted object
storage, and must never replace a database containing newer records.

## 2. Preserve the accepted routing repair and artifact identities

The old web image used the generic api name also owned by AccessLobby on the
shared dokploy-network. The running replacement bakes
http://matlao-api:3001/api/:path* into the Next.js rewrite. The alias belongs to
Matlao's private network; PostgreSQL and the API publish no host ports. The
fixed-IP hosts entry has been retired. Keep the private alias and the necessary
existing Traefik route, TLS and subnet settings.

Cursor reports that the API moved from 172.31.250.4 to 172.31.250.6 and back while
the same web container continued resolving the alias and returning readiness200.
The unrelated shared api name still resolved to AccessLobby. This is completed
routing acceptance, not an instruction to repeat disruptive network recreation.
CI also exercises the same boundary through scripts/check-container-routing.sh.

Readiness reports the source of the running API binary. The current expected
value is bddf1a900a6121f10f6a39c6b44415061f20fcfc, even though the web artifact is
newer. A source-only/reference update does not require rebuilding the API. If a
future API change is deployed, update the expected revision to its actual build.

The stronger smoke check supports:

```text
node scripts/smoke.mjs https://staging.matlao.com --expect-revision bddf1a900a6121f10f6a39c6b44415061f20fcfc
```

A staging Access gate may intentionally deny an unauthenticated command-line
request. Use its approved tester/service access path or separately record an
internal smoke check; do not disable the gate to obtain a green result. Public
browser acceptance remains separate.

## 3. Resolve hostname-scoped HTTPS and staging access

The reported public525 at 15:20:59 UTC is an origin TLS handshake failure. The
origin presented a self-signed default Traefik certificate, and three HTTP-01
attempts received Cloudflare520 for /.well-known/acme-challenge/. The certificate
is a concrete defect, but the entire failure is not diagnosed by that fact alone.

1. Inspect Cloudflare's stored A/AAAA/CNAME record content and any origin rules
   for staging.matlao.com. Confirm the intended origin49.12.212.170; proxied
   public DNS answers do not reveal the stored origin. Correlate hostname/SNI,
   Traefik router and bounded TLS/ACME logs before changing a record.
2. Establish a hostname-scoped tester restriction for staging.matlao.com. A
   Cloudflare self-hosted Access application can provide this additional staging
   gate; AccessLobby remains Matlao's identity system. Hidden catalogue visibility
   and an SSL outage are not access restrictions.
3. Preserve protection during the exact AccessLobby callback journey. Do not
   preemptively add a public bypass for /api/auth/callback. Test the Access cookie,
   query preservation and top-level return. If an observed incompatibility needs
   an exception, scope it narrowly and retain all OIDC state/PKCE checks.
4. Account for the known direct-origin route. Enforce the staging restriction at
   Matlao's origin boundary using a supported scoped mechanism, such as verified
   Access JWTs or an established authenticated proxy path. Header presence alone
   is not validation. Do not change a shared-host firewall in a way that affects
   AccessLobby or the shops. An unauthorized direct-origin request must be denied.
5. Choose the narrowest proven certificate path below. Keep Cloudflare proxied
   and Full (strict); preserve other hosts, certificate resolvers and shop routes.

| Existing condition | Repair |
| --- | --- |
| Qualified automated DNS-01 resolver and scoped credentials exist | Reuse them for the Matlao hostname. DNS proof does not require working origin HTTPS. |
| No established DNS-01 setup | An exact-host Cloudflare Origin CA certificate installed through Dokploy's supported facility is a practical bootstrap. Track its expiry. |
| Continue current HTTP-01 | First prove the public challenge route reaches Traefik and is not intercepted by Access, Workers, WAF or a bad route. Do not keep retrying without a changed diagnosis. |

HTTP-01 starts on port80. Let's Encrypt follows permitted redirects without
validating a certificate encountered on an HTTPS redirect; Cloudflare may still
reject its own connection to the origin. Therefore merely pointing DNS at the
host does not guarantee issuance. DNS-01 and Origin CA avoid that HTTP dependency.

Verify both the public authorized browser path and an origin test using the
actual SNI name. Do not count curl -k as certificate acceptance. Origin CA is
trusted by Cloudflare, not ordinary direct browsers: use the appropriate origin
CA trust for that check and validate the public certificate chain separately.
Confirm an unauthorized browser/direct-origin request is denied and neighboring
apps still work.

The owner already authorized Matlao staging setup. If account access or a scoped
credential is unavailable, request that exact access handoff using protected
storage. Do not request the same general approval again or put tokens in chat.

## 4. Continue the active AccessLobby application

Do not recreate the request, DNS proof, independent review, client or activation
job. The owner's latest report records:

| Field | Activated staging value |
| --- | --- |
| Registry application | 5ce18982-9c43-4a08-ac8f-0b070cedbd87 |
| Name / client ID | Matlao staging / matlao-staging |
| Registry state | active, first-party, hidden, authenticated_open |
| Independent review | MATLAO-STAGING-20261209 |
| Activation job | 93d702ae-1948-44b7-b79f-17d80a4cf695; succeeded 15:40:25 UTC |
| DNS proof | _accesslobby-verify.staging.matlao.com; match recorded |
| Callback | https://staging.matlao.com/api/auth/callback |
| Post-logout URL | https://staging.matlao.com/ |
| Backchannel logout | Omitted; no qualified Matlao endpoint |
| IAM profile | public client, authorization code only, PKCE S256 |
| API token audience | accesslobby-api |
| Client secret | None; do not invent or require one |
| Issuer | https://iam.accesslobby.realjanelove.com/realms/accesslobby-first-party |
| Identity API | https://api.accesslobby.realjanelove.com |

The client ID is now in the protected staging environment. The temporary
provisioning client was removed. Active registry clients are admitted dynamically;
no legacy allowlist change is required. Broad entry does not grant staff rights.

Once HTTPS works, complete a real journey through the exact origin. A303 proves
only login initiation. Confirm callback exchange, signed verified-email claim,
/v1/me peer receipt, /v1/application-entry admission for matlao-staging, local
Free account, secure session and subsequent authenticated reads. Record existing
verified-person login, new signup, denial, revocation, local logout and session
behavior after API restart without exposing tokens or private identity data.

### Verify genuine email control and self-service signup

Preserve Matlao's email_verified:true requirement. Inspect actual
registrationAllowed, enabled verification actions and SMTP. Earlier evidence
reported realm-wide email verification off. Do not assume client activation
changed that or toggle the shared realm without AccessLobby's owned change and
existing-consumer regression checks.

The earlier AccessLobby Jane evidence was genuine inbox verification initiated
by an operator; it did not establish unassisted signup. Targeted real verification
may qualify an assisted staff beta, labeled as such. Never set a database
emailVerified flag to manufacture acceptance.

Before open signup, an authorized staging tester who has no AccessLobby identity
must register from Matlao, initiate and complete the supported verification flow
without staff intervention, return through a fresh code/PKCE exchange and obtain
their own account. Also test an existing unverified identity. Implement any
missing verification capability within AccessLobby's approved contract. Do not
insert an undocumented provider-specific parameter into Matlao as a shortcut.

Production remains separate. Use AccessLobby's current onboarding/operator
contract for its future owner request, DNS proof, independent review and private
activation in an approved production identity environment. Do not rerun the
completed staging workflow to solve a production or HTTPS issue.

## 5. Provision private B2 storage in parallel

Provision the staging bucket first with a manually created bucket-restricted
application key. Keep production bucket/key independent when provisioned; their
absence need not block staging. Runtime needs readFiles, writeFiles and
deleteFiles for its Head/Get, Put/Copy and deletion operations. Backblaze also
requires its listAllBucketNames compatibility option for bucket-restricted SDK
keys; this lists names, not other buckets' objects. Do not grant bucket/key
administration to runtime services or use the unsupported S3 master key.

Apply [ops/b2-cors.staging.json](../ops/b2-cors.staging.json) through the S3 API
configuration interface. It permits the exact origin https://staging.matlao.com,
methods PUT/GET/HEAD, and the application-set content-type header. This is the
AWS CLI --cors-configuration / S3 format, not the Backblaze native corsRules
format. If using the console/native API, map it to the equivalent S3 operations.

OPTIONS is the browser's preflight, not a valid S3 AllowedMethods entry.
Content-Length is browser-controlled and must not be set by JavaScript. Current
Matlao code signs the expected length and sends a File; its only explicit upload
header is Content-Type. Preserve signed length and the server's HeadObject length
checks. The current uploader does not read ETag, so exposing it is unnecessary.
Do not add Authorization or cookies to the signed object request.

CORS configuration uses a protected operator/admin credential: PutBucketCors
needs writeBuckets, which Backblaze does not allow on bucket-restricted keys.
Do not broaden the runtime key to administer the bucket. PutBucketCors replaces
the bucket's CORS configuration; inspect/preserve any intended existing rules,
although a dedicated new staging bucket should have none to retain.

Store B2_ENDPOINT, B2_REGION, B2_BUCKET, B2_ACCESS_KEY_ID and
B2_SECRET_ACCESS_KEY in /etc/matlao/staging.env with restricted permissions. Keep
keys, signed URLs and populated environment output out of chat, logs and Git.
Verify the bucket stays private and its intended encryption settings are active.

From the actual browser, verify preflight, PUT, completion, worker processing
and an authorized derivative read. Inspect additional requested headers if a
future SDK/code change introduces them; allow only those actually needed. A
saved bucket setting or successful server-only upload is not this browser test.

## 6. Complete publishing and populated recovery

After real sign-in, grant the intended local staff identity through the audited
Matlao operator script. Review genuine fine localities with their source/type;
an empty catalogue or broad cities mislabeled as suburbs does not meet the
publishing requirement. Then record:

- User A uploads an image and qualifying narration, reuses an owned library asset
  and submits a post with an approved fine locality and private context.
- User B cannot read/complete A's private media, alter A's post or become staff.
- A reviewer accesses only authorized sources, supplies an accurate transcript
  and at least 300 grounded article words, publishes, and A receives notification.
- The page works on another device; transcript matches public narration; private
  context/audio stay private. Deliberate public reuse requires explicit consent.
- An eligible illustrated offering receives a persisted participant enquiry and
  reply; an unrelated user is denied. Reports reach the real review queue.
- Restart preserves records and resumes bounded jobs without duplicate publication.

Publication remains a human-reviewed interim workflow, not automatic AI
transcription, keyword research or article generation. The connected post page
remains noindex until public SEO work is separately implemented and qualified.

Make an encrypted off-host populated database backup, retrieve it and restore
into a disposable database. Check identity/ownership, posts, enquiries, audit
and media-reference samples. Separately verify recovery of referenced private
media and restricted database roles. The current restore-check script uses
--no-owner/--no-acl and does not itself restore roles. Record retention, operator,
protected backup destination and measured restore duration. Never restore the
old empty dump over these records.

## 7. Port v8 without confusing reference and release

The owner has not run the earlier combined staging-plus-v7 prompt. Read
[PROTOTYPE-V8-INTEGRATION.md](PROTOTYPE-V8-INTEGRATION.md) and use the exact
references/prototypes/v8 source. V8 is cumulative; no intermediate v7 release,
ZIP reimport or manual merge of v4-v7 is needed.

HTTPS and B2 setup can proceed while bounded frontend work uses an isolated
worktree. One integration owner controls shared contracts/migrations. Start
with the connected shell and compatible styles together, followed by a real
media-array renderer, public narration and feed/detail presentation. Keep Sign
in/Profile/Create visible at every supported width. Add capture into real
uploads and applicable collection/consent/offering UI. Then complete backend/UI
slices for profiles, responsive media, discovery, library metadata, attribution,
portfolios, saved records and shortlist preferences.

Retain connected sessions, CSRF, ownership, private alias and server mode. Do not
replace them with v8's static export or browser-local actor/storage simulation.
Hair remains the only publishing domain; the other nineteen are discovery
proposals. Reference adoption, preview refresh, connected port, staging acceptance
and production deployment each require their own accurate status.

## 8. Promotion, rollback and reporting

127.0.0.1:5000 is staging-local. On production that address refers to production
itself. Transfer accepted immutable artifacts through an authorized durable
registry or supported artifact workflow, verifying destination digests, platform
and source. Do not expose the loopback registry or assume a rebuild is identical.

Production49.13.152.39 still needs qualified identity, separate application
configuration, trusted route, distinct database/B2 credentials and actual
recovery/user acceptance. Its partial AccessLobby stack is not a production
issuer. Do not silently use the staging realm to meet a date.

### Preserve the reported rollback pair

| Item | Value |
| --- | --- |
| Earlier web manifest | 127.0.0.1:5000/matlao-web@sha256:86724e0627c74798ff39dd21ca724fe71590acd837d269d203705b0278c6045c |
| Earlier web image ID | sha256:2f82789ee0841b9c07bb77666b15b9ad2c0b4b71ff8b3c0d1e65a2185f9f25c0 |
| Matching old routing override | /opt/matlao/rollback/bddf1a9/compose.routing.yml |
| Matching old environment | /etc/matlao/staging.env.bddf1a9 |
| Shared API artifact | The bddf1a9 API digest recorded above |
| Persistent volume | matlao_postgres_data |

The old web depends on its matching fixed-IP routing override; never roll back
only that image. Inspect the exact Compose file list/project/env before invoking
up -d. The old environment predates client activation: if it must be used for
rollback, reconcile the approved current client configuration securely and then
recheck sign-in instead of claiming that the stale environment preserves login.
New accepted releases need their own matching rollback configuration. Never add
-v to compose down or overwrite the application database with the empty backup.

Report source and per-component image identities, immutable digests, environment,
certificate/access path, actual callback/verification outcome, B2/browser upload,
two-user results, populated restore, neighboring app checks and exact rollback.
Use PASS, FAIL, BLOCKED or NOT RUN; distinguish supplied reports from repeated
observations. List unavailable benefits honestly. Paid plans, shop/FLAIROC,
promotions, organization publishing, follows, automatic AI publication and SEO
indexing remain unfinished; these foundation steps do not complete that scope.

## Primary references

- [Docker network aliases](https://docs.docker.com/reference/compose-file/services/#aliases)
- [Cloudflare525](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/error-525/)
- [Let's Encrypt challenges](https://letsencrypt.org/docs/challenge-types/)
- [Dokploy with Cloudflare](https://docs.dokploy.com/docs/core/domains/cloudflare)
- [Cloudflare Origin CA](https://developers.cloudflare.com/ssl/origin-configuration/origin-ca/)
- [Cloudflare Access browser cookie](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/)
- [Cloudflare Access application token](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/application-token/)
- [Backblaze S3 application keys](https://www.backblaze.com/docs/cloud-storage-s3-compatible-app-keys)
- [Backblaze CORS](https://www.backblaze.com/docs/cloud-storage-cross-origin-resource-sharing-rules)
- [Backblaze S3 Put Bucket CORS](https://www.backblaze.com/apidocs/s3-put-bucket-cors)
- [S3 CORSRule schema](https://docs.aws.amazon.com/AmazonS3/latest/API/API_CORSRule.html)
- [Fetch forbidden request headers](https://fetch.spec.whatwg.org/#forbidden-request-header)
- [AccessLobby onboarding](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/docs/consumer-onboarding.md)
- [AccessLobby daily operator guide](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/docs/runbooks/accesslobby-operator-daily-guide.md)
- [Assisted verification evidence](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/docs/qa/wordpress-jane-2026-11-25/README.md)
