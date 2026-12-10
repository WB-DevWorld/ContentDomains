# Matlao staging: continue from protected ingress

Updated from the 10 December 2026 operator report. Repeat login, local logout/
SSO re-entry, API restart at 00:26 UTC and the bounded staging web release passed.
The same personal Free owner account remains. Web now runs 84c3393 at manifest
sha256:1a02218f803b688b47acecd1ac74bac544e1bc092b9cacbcdf6c07641d1d8e0c;
API/worker remain bddf1a9. The 23:50 zero-account count remains historical.

No media files or approved places exist yet. Start upload now; place approval and
the intended reviewer can be prepared in parallel. The copied account backup has
not been restored. The observed five-minute session needs a focused recovery check
during unfinished work, without repeating the completed identity baseline.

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
verify and both containers passed, publication skipped. The separate staging build
from that source is now deployed. Documentation-only bc8a3d7 also passed CI run
48436051248; that commit is not the deployed web binary's source.

The following host/provider observations are **operator-reported**, not live checks
performed by this documentation update:

| Area | Latest result | Still unaccepted |
| --- | --- | --- |
| Running stack | Staging 49.12.212.170; web 84c3393 at 1a02218f digest; unchanged API/worker bddf1a9; private matlao-api routing | Actual media/publishing and production qualification |
| Protected HTTPS | cloudflared 2026.12.0 tunnel; approved tester reached signed-in feed; unauthorized public requests redirected to Access | Direct connector negative-token evidence and Access-expiry recovery |
| Public origin bypass | Direct Host/SNI requests returned 404 after disabling the Matlao Traefik route | Do not confuse 404 with a JWT-verifier test |
| AccessLobby | One personal Free owner account retained through repeat login/local logout/SSO re-entry; API restart preserved Library access; first session expired after about five minutes | Expiry during unfinished work, separate-user isolation, provider revocation/all-app logout and self-service signup |
| B2 | Private bucket; no-expiry bucket-scoped key; full readback includes writeBuckets; object operations passed; unsigned read 401 | Narrower runtime key, diagnostic version cleanup and browser/worker flow |
| Data | One account retained; no media files or approved places; protected 00:11 dump and matching off-host copy | Ready media, approved locality, publication, participant checks and encrypted restore |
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

## 4. Retain accepted identity and test the actual expiry boundary

The first verified sign-in, repeated account reuse, ordinary local Sign out/SSO
re-entry and API restart survival are now operator-reported PASS. The same personal
Free account and owner membership remained. Valid prior-cookie sessions were
revoked/replaced on re-login. The first session had already expired after about
five minutes, so its row remained historical; do not count it as an active session.
At 00:26 UTC on 10 December the API restarted with the same image/DB/account and
Library still opened signed in.

Ordinary Sign out was accepted as a protected action and returned feed/profile
to the signed-out welcome. Re-entry used existing AccessLobby SSO without another
password prompt. Provider/all-app logout was not performed. These accepted checks
do not establish every CSRF rejection case or provider revocation scenario.

### Focused expiry-recovery acceptance

Start the normal media journey with files and genuine context ready, then use
disposable form content for one controlled check near the observed expiry. The
current code dispatches matlao:session-expired on protected API 401, clears the
session and unmounts Studio. Unsent values, media selections and submission request
ID are only in memory. The direct signed storage PUT can succeed while the later
authenticated completion fails; its 100% progress indicator is not a ready asset.

Observe the actual failing stage and durable media/post result, then use the
existing sign-in link with returnTo. Confirm the same account and already-confirmed
media survive. Inspect existing posts/reservations before resubmitting an ambiguous
operation. Do not invent a refresh endpoint or treat the frontend refresh() helper
as credential renewal; it only re-fetches /api/auth/me. Preserve token, receipt,
CSRF and ownership validation and the shared realm lifetimes.

If this demonstrates unsent-work loss, make a bounded recovery correction with
same-account privacy and meaningful expiry/ownership checks before public creator
readiness. Record the current limitation honestly while completing the supervised
first publication. A second identity is not required for the normal first upload.

New-person self-service registration/verification/resend, independent-user isolation
and separately chosen provider logout remain outstanding. Use the specific approved
additional identities/browser access when those checks need them.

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

Use the already-admitted Free member at /library/ now. Upload one approved image
and separate narration with decoded duration 60–300 seconds, each nonempty and
at most 64 MiB. No approved locality, reviewer or second account is required.
The actual flow is reservation -> browser preflight/signed PUT -> authenticated
completion -> immutable original copy -> worker decode/rendition -> ready ->
owner-authorized read. Record asset IDs, decoded duration and job outcomes.
Completion or 100% transfer alone does not establish ready playback. Verify permitted-origin CORS, absence of a
matching allow-origin for an unapproved origin, private unsigned reads denied and
tampered/expired signed URLs rejected. Do not log signed URLs or full recordings.

Browser upload, completion, decoding and rendition read remain NOT RUN. Readiness
checks migrations/database; /auth/me media capability checks whether five
variables are nonempty. Neither establishes storage or processing success. Inspect
job state as the real flow runs. No live upload has started and no new job readback
was supplied; there is no reported backlog to reset. The worker claims pending and expired-running jobs,
not blocked jobs; review and retry only affected blocked work if it actually appears.

## 6. Complete one real publishing and enquiry journey

The admitted member can create a collection and request the actual first-post
locality in Studio's Can't find your place? flow while media uploads are tested.
POST /api/place-requests accepts name, parentName and actual countryCode; the
pending request does not yet satisfy post submission.

For the intended reviewer, use scripts/grant-review-role.mjs with the local
identity UUID from /api/auth/me.user.id, an authorized moderator/admin role and
a real operator reference, under the protected MIGRATION_DATABASE_URL environment.
The script's argument order is identity UUID, role, operator reference. Do not
use account.id or an external person ID. The runtime cannot self-grant this role;
reload and verify editorialReview capability after the authorized grant.

In /review-queue/ approve the one relevant genuine fine locality with evidence
and an actual source, using the existing place-request approval form. Supported
kinds include town, village, hamlet, suburb, neighbourhood and locality. Return to
Studio, re-search and select the approved result. One real locality suffices;
a global catalogue import is not a prerequisite, and countries/regions/large
cities must not be relabelled to pass validation.

An intended reviewer can be prepared independently of uploads. The code does not
enforce author/reviewer separation, but a one-account publication does not satisfy
later independent-person visibility or isolation acceptance.

Using actual accounts and the existing application:

- Create/reuse an image and narration from the account library; publish a post with
  its collection/domain/fine locality through the current human review path.
- Reviewer supplies a faithful public transcript and at least 300 source-grounded
  useful article words, records the required attestations, reviews the current
  returned post version, publishes and triggers the owner notification. Do not invent context to meet the article minimum.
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

## 7. Prove recovery from the recorded backup and preserve rollback

The operator created the protected account-bearing dump
/opt/matlao/backups/20261210T0011Z/matlao-20261210T0011Z.dump
with SHA256 14381d7ad331b8627e5b19b25cd5f70b9e5e6c8a3edfebc83beb0947dee9aced
and a matching off-host copy before cutover. It has not been restored. Do not
reclassify checksum agreement or a protected file as encrypted restore acceptance.

After media/publication records exist, create the corresponding populated encrypted
off-host backup, retrieve and restore separately, and verify ownership, posts,
reviews/notifications, enquiries/audit and media-reference relationships. Separately
prove referenced object, restricted DB-role/grant, authentication-key and compatible
configuration recovery. Preserve the live account and never overwrite it with an
older dump.

backup.sh makes a custom-format dump/checksum. restore-check.sh uses an isolated
database and --no-owner/--no-acl; it does not establish role/media/key recovery.
Record retention, operator, recovery point/time objectives and measured restore time.

The current application rollback is /opt/matlao/rollback/pre-web-20261210T0011Z,
paired with prior web 127.0.0.1:5000/matlao-web@sha256:927eadbd0e20d3ac4d02bd414ab2311f7b5953a6c8d7a6417735b5a6aba36287. Keep its compatible protected environment and
tunnel/Access routing. The API/worker remain bddf1a9. Application rollback does not
authorize an automatic database restore. Preserve DB volume and authentication key.

The pre-tunnel route snapshot and older 86724e fixed-address web/environment are
historical fallbacks, not the current rollback choice. Restoring the pre-tunnel
route alone could reopen public-origin access.

Production 49.13.152.39 remains separately unqualified: approved identity, app
configuration, storage, ingress, recovery and real journeys are still required.
The staging-local registry address is not the same registry on production.
Promote accepted immutable artifacts through an authorized path and verify digests;
do not infer production readiness from this staging web release.

## 8. Preserve the deployed frontend and continue from observed gaps

The owner's earlier frontend exclusion applied only to that one prompt. V10 remains
the reference under PROTOTYPE-V10-INTEGRATION.md, adapted to real AccessLobby/API
authority. Shell, gallery, social presentation and Studio approval copy through
84c3393 are now reported deployed at the recorded 1a02218f manifest. The post-cutover
fresh login, Create note and signed-in Library check passed. Do not rebuild or
redeploy the same completed slice merely to repeat the acceptance report.

Proceed on this artifact with real upload, approved locality, review and publication.
Any subsequent bounded fix should address an observed issue, including recovery
of unsent work across the short session boundary. Keep account/ownership checks,
private media, runtime source/digest accounting and the recorded rollback pair.
Prototype browser-local simulation must not become connected production authority.

Production remains a separate decision. This staging acceptance does not deploy
or qualify the production host.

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
