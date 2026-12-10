# Matlao staging: continue from protected ingress

Updated after the successful first-member sign-in reported at 23:51 UTC on
9 December 2026. The intended verified member has one personal Free account,
owner membership and one active session. The earlier refused attempt was a
different unverified identity; the zero-account count was at 23:50, before success.
Continue with session continuity/logout, a controlled staging web release and
real browser publishing. Existing-member verification and provisioning are complete.

The earlier frontend exclusion applied only to that prompt. Bounded v10 connected
frontend integration may proceed in parallel under
[PROTOTYPE-V10-INTEGRATION.md](PROTOTYPE-V10-INTEGRATION.md). It does not need to
interrupt the accepted ingress or delay authentication, media and recovery qualification.

## 1. Start from the recorded state

Read [the setup record](STAGING-SETUP-RECORD-2026-12-09.md) for exact resources,
protected file locations, evidence limits and rollback references. Read
[CURSOR-HANDOFF.md](CURSOR-HANDOFF.md) for the execution instruction.

The connected shell is 06d3821, media is 3dff8641, social presentation is a23c5ae1
and Studio approval copy is 84c3393c8bcb7bd5f7a388a5af726a301977569a. The last is the
exact source checked by [CI run 48432276214](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48432276214):
verify and both containers passed, publication skipped. These accumulated frontend
changes are not yet deployed.

The following host/provider observations are **operator-reported**, not live checks
performed by this documentation update:

| Area | Latest result | Still unaccepted |
| --- | --- | --- |
| Running stack | Staging 49.12.212.170; project matlao; unchanged web b9b44bf and API/worker bddf1a9; private matlao-api routing | New frontend deployment is not asserted |
| Protected HTTPS | cloudflared 2026.12.0 tunnel; approved tester reached signed-in feed; unauthorized public requests redirected to Access | Direct connector negative-token evidence and Access-expiry recovery |
| Public origin bypass | Direct Host/SNI requests returned 404 after disabling the Matlao Traefik route | Do not confuse 404 with a JWT-verifier test |
| AccessLobby | Active matlao-staging; intended verified member admitted at 23:51, one Free account/owner membership/active session | Repeat account reuse, logout, restart/expiry, separate-user isolation and self-service signup |
| B2 | Private bucket; no-expiry bucket-scoped key; full readback includes writeBuckets; object operations passed; unsigned read 401 | Narrower runtime key, diagnostic version cleanup and browser/worker flow |
| Data | One personal Free account reported at 23:51; 23:50 zero count is historical; no new post/job recount supplied | Current protected backup, publication, participant checks and populated recovery |
| Neighbors | Both headless shops and AccessLobby discovery returned 200 | Unrelated shop.matlao.com remains 525, unchanged and out of scope |
| Production | Unchanged | Separate identity, release and operational qualification |

Do not recreate active resources because an older handoff calls them missing.
Preserve local work before fetching the branch. Preserve the running component
identities, database volume and authentication key while accepting individual journeys.

## 2. Maintain the owner's nonsecret record

The readable Windows setup note has been redacted, according to the operator.
Preserve that separation: configuration/evidence in the readable record; credentials,
JWTs, signed URLs and private keys only in protected storage. Do not publish the one
approved tester's personal email in Git. Reference the protected operator record instead.

Before each mutation, capture a timestamped protected snapshot of the current
configuration. For ingress this includes the tunnel configuration and credential
reference, compatible Compose/route files, Access application/policy settings,
DNS record and current images. Do not print an expanded secret-bearing Compose
configuration or an entire environment into logs/chat.

Append actual observation time, operator, result and safe evidence location. Record
exact configuration/image identifiers still missing from the current report. The
old pre-tunnel route file is not a safe replacement for this current snapshot.

## 3. Preserve the accepted tunnel and close its remaining evidence gaps

### Resources already created

| Resource | Recorded identifier |
| --- | --- |
| Tunnel | 7ae28ebe-d45f-4ae0-aada-2c169b7ee6eb |
| Access application | a7da0658-dc5e-41c4-acdb-9a4301634ab7 |
| Access policy | 59763e30-4309-452e-8cba-065da2bd83d8 |
| Team | tight-boat-a90d |
| Proxied CNAME record | 82c5e4c58d882bd27e1d995e471169a2 |
| Connector | cloudflared 2026.12.0, only Matlao's private network |
| Approved testers | Exactly one; identity remains in the protected operator record |

Retain the required-Access configuration, exact team and application audience.
Capture the effective originRequest.access.required, teamName and audTag safely,
plus the pinned image digest, full CNAME target, configuration paths and restart
policy. Do not invent an audience from an application UUID; use the actual readback.

Traefik 3.6.7 received no verifier plugin. The old Matlao route no longer serves
public traffic. The tunnel path is the chosen ingress; there is no outstanding
A-record-to-host or Origin CA issuance prerequisite. The earlier 164.132.87.74 DNS
target, public 525 and default origin certificate are historical setup findings.
Keep the zone SSL mode and unrelated DNS/proxy/firewall configuration unchanged.

### Retain proven results and distinguish remaining tests

- Approved browser feed access over trusted HTTPS is reported accepted.
- Unauthenticated and forged-assertion public requests returned an Access 302.
- The callback gate preserved its query; actual application authentication did not complete.
- Direct requests with Matlao Host/SNI returned 404 after the old route was disabled.
- Both headless shops and AccessLobby discovery retained HTTP 200.

A forged header sent to Cloudflare can be replaced at its edge. That response does
not establish that the connector rejects missing, forged, expired or wrong-audience
Access tokens. Complete a narrowly scoped, supported local connector/verifier test
and record its evidence without exposing tokens or introducing a public bypass.
Keep this evidence separate from the public gate and direct-route 404 tests.

For the real browser round trip, preserve the complete callback query, Matlao's
state/nonce/PKCE checks and secure host-only cookies. Do not add public bypasses for
/api/auth/login or /api/auth/callback. Later test interrupted/expired Access sessions
without disabling verification. Access remains the staging tester restriction;
AccessLobby remains the application's identity authority.

Keep exactly the approved tester policy. Independent application identities may be
tested through authorized browser sessions; do not silently widen the Access policy
to arbitrary people or a whole email domain. Obtain an explicitly approved tester
identity only when an additional person's gate access is actually needed.

Do not repeat successful DNS/tunnel provisioning or diagnose unrelated
shop.matlao.com in this task. Record a new regression only if current evidence shows it.

## 4. Continue from the first successful member session

The intended member's first admission/account/session is PASS, operator reported
at 23:51 UTC on 9 December 2026. Preserve the active client, exact callback/logout
URLs and protected ingress. Mailbox completion, administrator access and targeted
send are no longer blockers for this account. The email/action screenshots support
the owner's account-update report; the later live login is distinct from the
temporary local Studio fixture.

Use the verified member from the protected operator record for the next checks.
The refused attempt was a different identity that remained unverified. Do not
weaken email validation or conflate its refusal with the admitted member.
[ACCESSLOBBY-EMAIL-VERIFICATION.md](ACCESSLOBBY-EMAIL-VERIFICATION.md) remains the
authorized procedure if another account later needs genuine verification.

Through https://staging.matlao.com, complete:

1. Repeat login and confirm the same issuer/subject/person mapping, local account
   ID, personal kind, Free plan and owner membership. Same-browser callback replaces
   its prior local session; count active unrevoked/unexpired sessions separately
   from historical rows. Do not enforce an invented global single-session limit.
2. Use the existing Matlao Sign out, confirm its cookie is cleared and /api/auth/me
   is unauthorized, then sign in again to the same account. This is local this-app
   logout. AccessLobby SSO may legitimately supply the next login without a password
   prompt. Provider/all-app logout needs its own completion evidence and is not
   exercised implicitly by the ordinary button.
3. Qualify a legitimate CSRF-protected mutation, denial, expiry/provider revocation
   and API restart with the same DB/encryption key. Sessions currently last at most
   one hour or the shorter provider capability lifetime; do not promise refresh.
4. Proceed with first-user upload/reuse/submission while separate authorized
   identities are arranged for foreign-resource failures, ownership and enquiries.
   Add gate access only for an explicitly approved additional person's browser.
5. Qualify genuinely new self-service registration, email initiation/completion/
   resend and return to Matlao separately. Assisted verification of the existing
   member does not complete this public signup journey.

The first successful login also removes the earlier verification dependency for
the staging frontend release. Follow section 8 after capturing baseline session
behavior; do not wait for all discovery/commerce features or every later tester
before deploying the bounded completed frontend changes.

## 5. Qualify the existing B2 configuration

### Preserve successful object checks and narrow the observed runtime scope

The key is now reported restricted to the exact staging bucket with no expiry and
without listAllBucketNames. Put, Head, Copy, Get and Delete passed, unsigned reads
returned 401, and the disposable probe was reported removed. Preserve those results;
do not recreate the bucket or require a production bucket to continue.

The latest setup record includes full capability readback at 18:31 UTC and confirms
writeBuckets and other bucket-administration capabilities. The key is bucket-scoped
but broader than this application's object workload. Retain that evidence instead
of repeating discovery merely to refresh a report. Version cleanup remains unproven.

Matlao currently performs object Put/Head/Copy/Get/Delete and does not list buckets.
The successful object checks demonstrate that missing listAllBucketNames is not
a blocker for those operations. Do not broaden visibility for a ListBuckets test.
The current name-based object paths need readFiles/writeFiles; permanent version
cleanup additionally needs deleteFiles on the credential assigned to cleanup.
Grant only capabilities justified by the accepted application/cleanup workload.
Create a narrower key through the supported capability API, verify it, switch the
protected environment, then revoke the old key. Keep an explicit replacement and
rollback sequence; do not revoke the working credential first.

### Continue with real browser upload and worker processing

Use an operator credential for bucket administration and metadata that the runtime
key cannot read. Confirm private access, encryption, Object Lock setting, CORS and
lifecycle without changing them merely to test permission.

The existing S3 CORS file is [ops/b2-cors.staging.json](../ops/b2-cors.staging.json):
exact origin https://staging.matlao.com; methods PUT, GET, HEAD; content-type header.
OPTIONS is the browser preflight, not an S3 AllowedMethod. Browser JavaScript must
not set Content-Length; preserve the server's signed length and HeadObject checks.
CORS permits browser use and is not object authorization.

Retain the completed SDK operation evidence, including byte/hash comparison and
application-style Copy metadata behavior if recorded. Fill only a concrete missing
check; do not rerun the whole smoke test without reason or touch existing user objects.
Keep exact diagnostic keys/version IDs for cleanup verification.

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

Browser upload, completion, decoding and rendition read remain NOT RUN. Readiness
checks migrations/database; /auth/me media capability checks whether five
variables are nonempty. Neither establishes storage or processing success. Inspect
job state as the real flow runs. The latest report had zero jobs, so there is no
reported backlog to reset. The worker claims pending and expired-running jobs,
not blocked jobs; review and retry only affected blocked work if it actually appears.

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

Keep current images, a timestamped snapshot of the accepted tunnel/Access/DNS and
compatible environment/route configuration, and the database volume. Record the exact
current snapshot path before another mutation. The pre-tunnel route backup at
/opt/matlao/rollback/pre-tunnel-20261209T1826Z/compose.routing.yml is historical evidence,
not the immediate rollback configuration. Restoring it alone could reintroduce a
public origin route without the chosen Access enforcement. Preserve protected ingress
and coherent DNS whenever rolling application artifacts back.

The old web 86724e artifact requires its old fixed-IP override; its environment
predates later identity/storage settings. It is a historical fallback, not the first
rollback choice. Preserve AUTH_ENCRYPTION_KEY; never add -v to compose down.

Production 49.13.152.39 remains a separate qualification. It needs approved identity,
its own app configuration, credentials/storage, trusted ingress, recovery and real
journeys. The staging-local registry address 127.0.0.1:5000 does not resolve to the same
registry from production. Transfer accepted immutable artifacts through an authorized
registry/artifact path and verify their digests. Do not claim the full commercial
launch from staging acceptance.

## 8. Continue bounded v10 integration in parallel

The owner's earlier frontend exclusion was specific to that earlier prompt; it is
not a continuing ban. Follow [PROTOTYPE-V10-INTEGRATION.md](PROTOTYPE-V10-INTEGRATION.md)
for the current reference and bounded connected changes. Preserve actual AccessLobby
authentication, API contracts, account ownership, durable library/publishing state,
private media and the accepted tunnel. Keep browser-local simulation out of connected
production behavior. Do not turn a v10 reference import into a whole-app overwrite.

The shell, media, social presentation and Studio approval-copy slices are complete
in source through 84c3393 with successful exact-commit CI and focused local checks.
Preserve them; the next milestone is their controlled staging release plus real
creator acceptance, not additional presentation scope.

After capturing baseline session continuity/logout, build from an exact reviewed
CI-passed source using the established staging image process. Pin the web image
digest, retain the current web/configuration/tunnel rollback pair, and check the
runtime source difference and API compatibility before cutover. Update only the
intended component; reuse unchanged API/worker artifacts with their true recorded
source instead of relabeling them as the new frontend commit.

Take a protected current database backup because a real account now exists.
Keep the DB volume, authentication key, private matlao-api route and Access tunnel.
After the web release, verify the existing account/session, fresh login, real
Create/Library routes and media access through the public protected hostname.
Record the resulting image identity and actual browser outcomes. Continue the real
upload/review/publication journey on the accepted artifact. Preserve a compatible
rollback without re-enabling the retired public origin route.

Production remains a separate release decision with its own identity and
operational requirements. Do not apply this staging cutover to the production host.

## 9. Required report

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
