# Continue Matlao from the first staging deployment

Prepared 9 December 2026. Read this before continuing the original Cursor
handoff. Preserve the existing staging database, host applications and identity
service. Production is not accepted or deployed by this document.

## 1. Evidence and its limits

The following host observations come from the owner's supplied Cursor report.
They have not been independently repeated by this repository change.

| Item | Reported result |
| --- | --- |
| Staging | ubuntu@49.12.212.170, project matlao, up at 14:39 UTC on 9 December |
| Running source | bddf1a900a6121f10f6a39c6b44415061f20fcfc |
| API manifest | 127.0.0.1:5000/matlao-api@sha256:e647224beb1df0404566a31ef53465ac6a93e3e5dd0dbb7765bea29228021032 |
| API image ID | sha256:70293751da95432cf5e7d2804fd18a2b5a3787be9f2342af9a4f3c1891fcc5f2 |
| Web manifest | 127.0.0.1:5000/matlao-web@sha256:86724e0627c74798ff39dd21ca724fe71590acd837d269d203705b0278c6045c |
| Web image ID | sha256:2f82789ee0841b9c07bb77666b15b9ad2c0b4b71ff8b3c0d1e65a2185f9f25c0 |
| PostgreSQL | postgres@sha256:1eff563f6c868b9b433566e9f3cf6e5c79fbd3b95bf70ec7277d376cdbfc50d7 |
| Schema | 0001_foundation through 0005_review |
| Internal checks | Feed 200; unsupported routes 404; expected API revision; anonymous session 401 |
| Login | 503: no Matlao client configuration; no live signup/callback/session accepted |
| Public staging | Cloudflare525 at 14:41 UTC; default Traefik certificate reported |
| Production | Host49.13.152.39 inspected only; no Matlao deployment; no qualified production identity environment established |
| Existing shops | Staging and production headless shops unchanged |

The empty-schema backup matlao-20261209T144019Z.dump had SHA256
2f4ccd7dd4fcfb1d4f3a7e6cdc76ded21322090a11fc57310be8ea01af1a3519.
The operator reports matching checksums after transfer and a roughly two-second
disposable restore showing five migrations, zero accounts and zero posts.
This is useful schema/transfer evidence. It does not prove populated recovery,
media recovery, production-role restoration or encrypted scheduled retention.

GitHub independently showed PR1 open, draft and mergeable at bddf1a9, with
[run48298186092](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48298186092)
successful and registry publication skipped. That CI result remains evidence for
that source, not for later commits or a live user journey. The routing repair
in this branch must pass its own CI and receive new image/release evidence.

## 2. Replace the temporary routing workaround

The initial image bakes http://api:3001 into its Next.js rewrite. The shared
dokploy-network also exposes AccessLobby under api. The operator's
/opt/matlao/staging/compose.routing.yml currently pins api to172.31.250.13.
Retain that complete configuration with the old images until replacement passes.

The repository repair keeps the Compose service api but gives it the distinct
matlao-api alias only on Matlao's private network. The web build now targets
http://matlao-api:3001. API/PostgreSQL remain off the shared proxy network and
publish no host ports. No fixed IP is needed by this contract.

1. Fetch the branch, inspect the new diff and require successful CI for the exact
   candidate. Preserve local changes and the old protected deployment definition.
2. Read the actual routing override. Identify its route labels, subnet/IPAM,
   access controls and any settings beyond extra_hosts. Do not discard useful
   settings blindly; preserve the real Matlao route in the maintained deployment
   definition. Do not publish populated environment or Compose output.
3. Rebuild the web image; changing its runtime INTERNAL_API_ORIGIN is insufficient.
   Record both application artifacts, their actual build source and digests. If
   retaining an unchanged API artifact, record its original build source honestly;
   otherwise build a matching pair from the new candidate.
4. Introduce the private alias and replace the web image before retiring the old
   api-to-fixed-IP dependency. Keep the existing database volume. Avoid network
   recreation unless the actual override makes it necessary and the outage is
   deliberately bounded to Matlao.
5. From the web container, confirm matlao-api resolves on the private project
   network and /api/health/ready through the web returns the intended Matlao
   revision. Recreate the API, observe its new address, and repeat without adding
   a hosts entry. Verify the neighboring AccessLobby application still works.

CI runs scripts/check-container-routing.sh against the real built Next image.
Its disposable fixture includes an unrelated shared-network api, verifies the
Matlao route, replaces the API with one at a different IP and checks the same web
container again. It does not alter the real host networks or establish live
staging acceptance by itself.

Use the stronger live smoke check with the actual release revision:

```text
node scripts/smoke.mjs https://staging.matlao.com --expect-revision SOURCE_SHA
```

SOURCE_SHA must be the deployed 40-character revision. A200 alone does not
establish that the intended backend answered.

## 3. Establish trusted HTTPS and deliberate staging access

A525 means the Cloudflare-to-origin TLS handshake failed;526 specifically means
certificate validation failed. The default Traefik certificate is a defect to
correct, but inspect the actual Matlao router, SNI, listener, firewall and bounded
TLS/ACME logs before assigning the complete cause.

An outage is not a staging access policy. Confirm or install an approved
hostname-scoped restriction for the intended testers before repairing public
reachability. Hidden AccessLobby catalogue visibility is not access restriction.
The restriction must permit the complete tester redirect/callback journey.

Preferred repair: use an existing qualified ACME resolver and fix only Matlao's
router/certificate configuration. DNS-01 can prove domain control without a
working origin HTTPS endpoint; there is no inherent certificate bootstrap
deadlock. If an appropriate resolver is absent, assess a scoped DNS-01 setup or
a hostname-specific Cloudflare Origin CA certificate using Dokploy's supported
certificate facility. Keep Cloudflare Full(strict). Do not replace the shared
proxy, weaken the entire zone or change the headless shops.

Check two distinct paths:

- Origin with the real SNI name, e.g. curl --resolve
  staging.matlao.com:443:49.12.212.170 https://staging.matlao.com/.
- The public Cloudflare/browser path for the same hostname, using an authorized
  tester if the staging gate requires one.

Do not count curl -k as TLS acceptance. For an Origin CA certificate, validate the
origin with its appropriate CA trust and verify the public Cloudflare certificate
chain separately; ordinary direct browsers do not trust Origin CA automatically.
Do not disable public-denial protections merely to make a smoke script pass.

## 4. Activate Matlao through the supported AccessLobby process

The earlier assertion that Matlao clients already existed is superseded by the
reported host inspection. Keep existing AccessLobby clients and other consumers
unchanged. Use AccessLobby's application registry and private provisioner, not an
IAM-only registration or a legacy ALLOWED_CLIENT_IDS edit.

Read the current operator guide and onboarding contract at the deployed source.
The source reviewed for this continuation is
850c95a1921ee88c6fe3f2d987130033a4fb1626.

Proposed staging request, subject to checking client-ID availability:

| Field | Value |
| --- | --- |
| Name | Matlao staging |
| Client ID | matlao-staging |
| Platform | web |
| Callback | https://staging.matlao.com/api/auth/callback |
| Post-logout URL | https://staging.matlao.com/ |
| Backchannel logout | Omit; Matlao has no qualified endpoint |
| Visibility | hidden |
| Admission | authenticated_open, with separate staging access restriction |

1. The intended existing owner requests the app at /apps/manage. Read the issued
   application UUID and DNS proof value; do not invent either.
2. Publish the exact issued TXT value at
   _accesslobby-verify.staging.matlao.com and select Verify DNS record. Preserve
   the record for the provisioner's fresh verification.
3. A different active person holding application_reviewer reviews the current
   first-party publisher, exact configuration and entry policy in the operator
   console. Record the current configuration hash and a non-secret reference.
   Do not fabricate a second identity to simulate independence or infer reviewer
   powers from application ownership. Approval alone leaves the app inactive.
4. Use the established private activation process. From the qualified AccessLobby
   API working directory, the direct documented commands are:

```text
node dist/provision-app.js APPLICATION_UUID --plan
node dist/provision-app.js APPLICATION_UUID --activate-first-party REVIEW_REFERENCE
```

The queued alternative is the existing application operator's Queue private
activation action, followed by the protected credential producer piping its
short-lived token to:

```text
node dist/activation-worker.js --job JOB_UUID --token-stdin
```

These are AccessLobby-owned commands, not Matlao scripts. They require its
protected identity database, approved public issuer, supported private IAM URL
and existing short-lived credential issuance/cleanup mechanism. Inspect the
current runbook: newer helper versions require wider temporary realm permissions
than older text suggests. Never put the token into public services, chat, command
arguments or Git. Do not install/start the laptop's Windows GitHub runner service
or change an existing AccessLobby deployment switch to bypass its release gate.

5. Read back exact issuer, registry status, callback/logout, PKCE S256 and API
   audience. The standard current public PKCE profile generates no client secret;
   leave ACCESSLOBBY_CLIENT_SECRET unset for that profile. Map only approved
   values into the protected Matlao staging environment and recheck readiness.
6. Prove a fresh user token resolves through /v1/me with a peer-session receipt
   and /v1/application-entry returns the same Matlao client with admitted:true.
   Active registry clients are admitted dynamically; no legacy allowlist change
   is required. Broad app entry does not grant Matlao staff or resource rights.

### Email verification and self-service registration are separate gates

Matlao correctly requires a signed email_verified:true claim. Preserve that check.
Read actual registrationAllowed, enabled verification actions and SMTP readiness;
neither source templates nor a200 discovery document establish live behavior.

The existing AccessLobby Jane evidence records a genuinely delivered verification
message initiated by an operator while global verification was off. It explicitly
does not qualify fully unassisted public verification. Targeted genuine verification
may qualify an assisted staff beta; label it accordingly. Never toggle a database
emailVerified flag as proof of inbox control.

Before public signup, a new person must start from Matlao, register, initiate and
complete the supported verification process without staff intervention, return
through a fresh code/PKCE flow and receive their own local Free account. Also test
an existing unverified person. Implement any missing verification capability
within AccessLobby's owned and approved contract. Do not add an undocumented
Keycloak-specific parameter to Matlao or flip realm-wide settings without the
AccessLobby-controlled change and existing-consumer regression checks.

## 5. Provision media, complete user journeys and prove populated recovery

B2 work can proceed in parallel with identity activation. Provision a private
staging media bucket and separate production bucket/configuration for later use.
Use bucket-restricted standard application keys, not the master key. The current
media implementation requires readFiles/writeFiles/deleteFiles for its Head/Get,
Put/Copy and cleanup operations; add other permissions only where the verified
integration requires them. Runtime services receive no bucket/key-administration
credentials. Verify encryption settings and an actual object.

Configure the S3-compatible CORS rules for https://staging.matlao.com, browser PUT
and applicable GET/HEAD, using the actual signed request headers. Native-only
CORS rules are not sufficient evidence for S3 requests. Keep the bucket private;
the backend authorizes short-lived URLs. Do not send app cookies to object storage.

Once genuine sign-in works, grant the intended local staff identity through the
audited Matlao operator script. Review genuine fine localities, including source
and locality type; do not seed broad cities as fake suburbs. Then record:

- UserA uploads an image and qualifying narration, reuses an owned asset and
  submits a post with a real fine locality and private context.
- UserB cannot read/complete A's private media, alter A's post or become staff.
- A reviewer accesses only authorized sources, supplies an accurate transcript
  and at least300 grounded article words, publishes, and A receives notification.
- The public page works on a second device; public transcript matches narration;
  private context/private audio stay private. Publication is human-reviewed.
- An eligible illustrated member offering receives a persisted enquiry/reply
  between its participants; an unrelated user is denied. Reports reach the queue.
- API/worker restart preserves records and resumes bounded jobs without duplicate
  publication or unauthorized access. Session and revocation behavior also pass.

After these records exist, make an encrypted off-host database backup, retrieve
it and restore into a disposable database. Check meaningful identity/ownership,
post, enquiry, audit and media-reference samples. Separately verify recovery of
the referenced private media and the restricted runtime-role setup. The current
restore-check script uses --no-owner/--no-acl and does not prove role recovery.
Keep the backup destination/key separate from ordinary media access. Record the
schedule, retention, operator and measured restore duration.

## 6. Promotion, rollback and report

127.0.0.1:5000 is a staging-local registry. On production that address refers to
production itself. Preserve the accepted artifacts in an authorized durable
registry or supported artifact-transfer workflow. Verify destination manifests,
platform and source; do not assume a fresh build from the same commit is the
identical artifact. Do not expose the unauthenticated loopback registry publicly.

Production49.13.152.39 still requires a qualified AccessLobby environment,
separate Matlao registration/configuration, trusted app route, distinct database/
B2 credentials, actual recovery and application acceptance. The reported partial
AccessLobby stack is not proof of a production issuer. Do not silently use the
staging issuer/realm as production to meet a date.

Keep the reported old image/configuration pair and database volume until the
replacement is accepted. A failed new web routing release can return to that
compatible pair. No new database migration is needed for this routing change.
Stopping Matlao or rolling back an image does not require deleting its volume or
restoring the empty-schema dump over newer records. Do not add -v to compose down.

Report the exact source and per-component image build identity, full immutable
digests, environment, domain/certificate path, application activation result,
assisted versus unassisted identity outcome, B2/CORS and two-user results,
populated restore, unchanged neighboring apps and rollback pair. Use PASS, FAIL,
BLOCKED or NOT RUN and distinguish operator reports from repeated observation.

Keep unfinished paid plans, shop/FLAIROC, promotions, organization publishing,
follows, automatic AI publication and indexing unavailable. Passing these
foundation gates does not complete the expanded product specification.

## Primary references

- [Docker network aliases](https://docs.docker.com/reference/compose-file/services/#aliases)
- [Cloudflare525](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/error-525/)
- [Cloudflare526](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-5xx-errors/error-526/)
- [Let's Encrypt challenges](https://letsencrypt.org/docs/challenge-types/)
- [Dokploy with Cloudflare](https://docs.dokploy.com/docs/core/domains/cloudflare)
- [Cloudflare Origin CA](https://developers.cloudflare.com/ssl/origin-configuration/origin-ca/)
- [Backblaze S3 application keys](https://www.backblaze.com/docs/cloud-storage-s3-compatible-app-keys)
- [Backblaze CORS](https://www.backblaze.com/docs/cloud-storage-cross-origin-resource-sharing-rules)
- [AccessLobby onboarding](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/docs/consumer-onboarding.md)
- [AccessLobby current daily guide](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/docs/runbooks/accesslobby-operator-daily-guide.md)
- [AccessLobby independent review](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/docs/runbooks/operator-console.md)
- [AccessLobby activation worker](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/docs/runbooks/operator-round-2.md)
- [Assisted verification evidence](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/docs/qa/wordpress-jane-2026-11-25/README.md)
