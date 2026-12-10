# Matlao staging: continue from protected ingress

Updated after the 10 December 2026 Hair publication. The setup record is the
current operator evidence: editorial web source `bb777a8`, API and worker still
`6e29986`, one published Hair post for Osu, and an encrypted disposable recovery
drill. Online renewal remains off. The 23:50 zero-account count remains
historical. Production is unchanged. Earlier setup observations remain in the
setup record and are not instructions to recreate resources or repeat publication.

`91adc57` failed CI run
[48584802174](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48584802174)
in the web build. Repair `919bcee` passed
[48592417802](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48592417802),
with publication skipped, and is not deployed. The later continuation is a
separate source with local tests and a disposable-database browser check. Keep
the accepted staging image pair until that exact source passes the full release
pipeline.

The earlier frontend exclusion applied only to that prompt. Bounded v10 connected
frontend integration may proceed in parallel under
[PROTOTYPE-V10-INTEGRATION.md](PROTOTYPE-V10-INTEGRATION.md). It does not need to
interrupt the accepted ingress or delay authentication, media and recovery qualification.

## 1. Start from the recorded state

Read [the setup record](STAGING-SETUP-RECORD-2026-12-09.md) for exact resources,
protected file locations, evidence limits and rollback references. Read
[CURSOR-HANDOFF.md](CURSOR-HANDOFF.md) for the execution instruction.

The current web is source `bb777a8742c6b04f195d62a2d09a4a3dc5aa7022`, checked by
[CI run 48557403885](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48557403885):
verify and both container jobs passed; publication was skipped. The API and worker
remain source `6e29986e2af70cf79e9477b2a13022bb09617c90`. Their separate staging
deployments are operator-reported. Earlier 84c3393/bddf1a9 image pairs are historical.

The following host/provider observations are **operator-reported**, not live checks
performed by this documentation update:

| Area | Latest result | Still unaccepted |
| --- | --- | --- |
| Running stack | Staging 49.12.212.170; web bb777a8, API/worker 6e29986; seven migrations; renewal flag false; private matlao-api routing | New social release and production qualification |
| Protected HTTPS | cloudflared 2026.12.0 tunnel; approved tester reached signed-in feed; unauthorized public requests redirected to Access | Direct connector negative-token evidence and Access-expiry recovery |
| Public origin bypass | Direct Host/SNI requests returned 404 after disabling the Matlao Traefik route | Do not confuse 404 with a JWT-verifier test |
| AccessLobby | One personal Free owner account; repeat login/local logout/re-entry and API restart passed; same-account Studio and editorial expiry recovery observed | Different-user recovery, provider revocation/all-app logout and self-service signup |
| B2 | Private bucket; object operations and four browser uploads/worker jobs passed; unsigned read denied; scope includes writeBuckets | Narrower runtime key, diagnostic version cleanup, video and foreign-owner checks |
| Data | Four ready assets, collection, approved Osu locality and one human-reviewed Hair post; encrypted off-host recovery checked in an isolated role/object/key drill | Independent-person visibility, privacy, enquiry and report acceptance |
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
- The callback gate preserved its query; the later intended member login completed at 23:51 UTC.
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

### Preserve the accepted repair and test different-person recovery

The repeated five-minute upload attempts established this failure. Do not repeat
that diagnosis or ask the user to keep racing the same deadline. The deployed
6e29986 repair implements expiry-aware retained work, in-context Code+PKCE recovery
and owned upload resume. Same-account Studio and editorial text recovery, recovered
narration and subsequent Hair uploads are accepted. Follow SESSION-UPLOAD-RECOVERY.md
for the remaining different-account isolation check; do not repeat deployment or
upload already-ready assets.

Online token renewal is separately implemented behind a default-off flag. Its live
public-client rotation policy is not established by the local fixtures. Keep the
fallback available regardless; do not change shared realm lifetimes, disable
verified email, invent a receipt-renewal endpoint or auto-replay publication.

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

Browser reservation, signed PUT, authenticated completion, worker processing and
playback are already recorded for four assets. The recovered narration and new Hair
narration measured 81.908345 and 138.359333 seconds. Preserve these assets and job
records. Video, foreign-owner denial and any unrecorded negative CORS/signed-URL
checks remain distinct acceptance work; do not repeat successful uploads.

Readiness checks migrations/database; /auth/me media capability checks whether five
variables are nonempty. Neither substitutes for the recorded storage/worker results.
Inspect and retry only an actually failed job. Do not reset the completed backlog or
log signed URLs and private recordings.

## 6. Preserve the published post and accept independent participants

The first Hair publication is complete on protected staging. The existing collection,
approved Osu locality, faithful public transcript, 381-word reviewed article,
publication audit and owner notification are recorded in the setup record. The
human reviewer grant and place request have already been resolved. Do not repeat
those steps or upload replacement media merely to produce another acceptance report.

The remaining checks require separate approved identities:

- A second person views the existing published post from a separate session/device.
  Owner context, private narration and editorial material remain unavailable to them.
- That person cannot read or complete private library assets owned by the first
  person, and cannot recover their unsent work by switching identities.
- A legitimate illustrated member offering receives a stored enquiry and reply.
  An unrelated identity cannot read the conversation.
- A report reaches the staff queue and receives an audited resolution. Process
  restarts preserve records without duplicating publication.

The one-account journey qualifies the human-reviewed foundation only. Automatic
transcription/AI publication, public SEO indexing, subscriptions, organization
publishing, official checkout, FLAIROC and paid discovery remain outside it. The
new follows/likes/saves/feed-mode source also requires its own release acceptance.

## 7. Retain recovery evidence and prepare the next release rollback

The latest coherent snapshot is /opt/matlao/backups/20261210T1422ZZ. The operator
retrieved and decrypted its off-host bundle, verified hashes and wrong-key refusal,
and restored seven migrations, roles, the published post and four media rows in
an isolated drill. Object recovery and authentication-key unsealing were checked;
live data and version pins were not overwritten. Exact hashes and evidence limits
are in the setup record. Earlier 00:11 and 12:13 dumps are historical, not current
restore targets. Do not repeat the completed drill without a changed recovery risk.

The current editorial web rollback is
/opt/matlao/rollback/pre-editorial-web-20261210T1352Z, with previous web e2ef8203
and the unchanged API/worker f3a35126. The pre-repair and pre-web snapshots describe
earlier releases. The pre-tunnel route snapshot could reintroduce public-origin
access and must not be restored alone.

The next social release adds migration 0008. After its corrected commit passes CI,
create a fresh API/worker/web snapshot. Apply migrations with
ops/migrate-and-grant.mjs, verify runtime DML on all four new social tables and
retain all seven prior migration checksums. Prove the previous pinned application
against the upgraded disposable database before cutover. Application rollback
leaves additive 0008 and social records in place. Preserve the database volume,
authentication key and tunnel; never restore stale data as an application rollback.

Production 49.13.152.39 remains separately unqualified: approved identity, app
configuration, storage, ingress, recovery and real journeys are still required.
The staging-local registry address is not the same registry on production.
Promote accepted immutable artifacts through an authorized path and verify digests;
do not infer production readiness from this staging web release.

## 8. Qualify the new frontend separately from the accepted release

V10 remains the reference under PROTOTYPE-V10-INTEGRATION.md, adapted to real
AccessLobby/API authority. The deployed editorial web is bb777a8, with real image,
narration, review and publication evidence. Its earlier shell/media/Studio changes
remain retained; they do not establish complete v10 parity.

`919bcee` passed its full pipeline and is not deployed. The continuation after it
is the social-release candidate and does not yet have a GitHub workflow result.
Run the full verification and container pipeline for that exact source, then
package a compatible API/worker/web release. Browser-check the changed
interactions and their empty/error/expiry states against the existing Hair post,
including the approved second identity. A disposable local database and fixture
identities do not replace that check. Preserve session, privacy, ownership,
narration and the existing published post throughout cutover.

Production remains a separate decision. Source changes and staging acceptance do
not deploy or qualify the production host.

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
