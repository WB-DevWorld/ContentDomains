# Matlao staging: continue from protected ingress

## MANDATORY INSTRUCTIONS FOR THE NEXT AI AGENT

Read [AGENTS.md](../AGENTS.md), [master memory](handoff/README.md),
[implementation status](handoff/IMPLEMENTATION_STATUS.md) and [decisions](handoff/DECISIONS_LOG.md)
in order before any work. Use these working files across tools, even without previous chat.
Check the current branch and latest dated deployment evidence. Maintain the tracker and
append decisions as you work. Complete [SESSION END](handoff/README.md#session-end)
and pass on the [next-agent block](handoff/README.md#mandatory-instructions-for-the-next-ai-agent)
before handoff. Report any write limitation and supply the full patch.

## Historical checklist and live evidence

This checklist was written around the first repair at `267e79c`. The
[setup record](STAGING-SETUP-RECORD-2026-12-09.md) subsequently recorded
same-member draft recovery, Explore, migration 0010 and the owner profile journey.
Use its latest applicable entry for running revisions, images and rollback. Read the
following sections as procedures and dated evidence. Keep the independent-person
checks open. Do not repeat completed setup or use an older baseline as a release command.

The earlier frontend exclusion applied only to that prompt. Bounded v10 connected
frontend integration may proceed in parallel under
[PROTOTYPE-V10-INTEGRATION.md](PROTOTYPE-V10-INTEGRATION.md). It does not need to
interrupt the accepted ingress or delay authentication, media and recovery qualification.

## 1. Earlier repair baseline for comparison

Read [the setup record](STAGING-SETUP-RECORD-2026-12-09.md) for exact resources,
protected file locations, evidence limits and rollback references. Read
[CURSOR-HANDOFF.md](CURSOR-HANDOFF.md) for the execution instruction.

At that point the web, API and worker ran source
`267e79ce24dd512998ac789492a73f77e05f46e1`, checked by
[CI run 48766856653](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48766856653).
The previous pair then was web `fdc6216e…` and API/worker `fef982ae…`, source
`93915bb`. Earlier image pairs are historical.

The following host/provider observations are **operator-reported**, not live checks
performed by this documentation update:

| Area | Earlier repair result | Open at that time |
| --- | --- | --- |
| Running stack | The staging server; API, worker and web 267e79c; nine migrations; renewal false; private matlao-api routing | At that time, member draft recovery and production qualification |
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
| Tunnel | Kept in the private operator record |
| Access application | Kept in the private operator record |
| Access policy | Kept in the private operator record |
| Team | Kept in the private operator record |
| Proxied CNAME record | Kept in the private operator record |
| Connector | cloudflared 2026.12.0, only Matlao's private network |
| Approved testers | Exactly one; identity remains in the protected operator record |

Retain the required-Access configuration, exact team and application audience.
Capture the effective originRequest.access.required, teamName and audTag safely,
plus the pinned image digest, full CNAME target, configuration paths and restart
policy. Do not invent an audience from an application UUID; use the actual readback.

Traefik 3.6.7 received no verifier plugin. The old Matlao route no longer serves
public traffic. The tunnel path is the chosen ingress; there is no outstanding
A-record-to-host or Origin CA issuance prerequisite. The earlier public-address DNS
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

The production server remains separately unqualified: approved identity, app
configuration, storage, ingress, recovery and real journeys are still required.
The staging-local registry address is not the same registry on production.
Promote accepted immutable artifacts through an authorized path and verify digests;
do not infer production readiness from this staging web release.

## 8. Qualify the new frontend separately from the accepted release

V10 remains the reference under PROTOTYPE-V10-INTEGRATION.md, adapted to real
AccessLobby/API authority. The deployed editorial web is bb777a8, with real image,
narration, review and publication evidence. Its earlier shell/media/Studio changes
remain retained; they do not establish complete v10 parity.

`93915bb` is the running social release. Continue with the existing Hair post
and an approved second AccessLobby person. Member likes, private saves,
comments, follow refusal, sign-in recovery and independent-person privacy were
not run in this release. A disposable local database and fixture identities do
not replace those checks. Preserve session, privacy, ownership, narration and
the existing published post.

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
