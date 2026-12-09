# Matlao staging setup record — 9 December 2026

This is the accessible, nonsecret operational record for the current staging work.
It records configuration, evidence, recovery references and remaining acceptance.
It is not proof that every listed setting or journey has been independently checked.
The date identifies this record; no additional live observation time is asserted.

## 1. Scope and evidence

- Current instruction: complete infrastructure, authentication, storage and operations.
- No frontend work, production deployment or live configuration change is made by this record.
- **Repository verified:** source/CI facts checked through GitHub and the local checkout.
- **Operator reported:** server, provider-console and browser observations supplied by Cursor.
- **Pending:** not yet accepted through the deployed environment; configuration presence is insufficient.
- Record actual UTC observation times and evidence references when Cursor completes each check.

| Item | Recorded value | Evidence |
| --- | --- | --- |
| Repository | `WB-DevWorld/ContentDomains` | Repository verified |
| Branch | `feat/production-foundation` | Repository verified |
| PR | [#1](https://github.com/WB-DevWorld/ContentDomains/pull/1) | Repository verified |
| Verified input commit, before this record | `890802bbf6e42adb9eb208d1a4b98c655c6846df` | Repository verified |
| CI | [48356794656](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48356794656) | Verify and container jobs succeeded; publish skipped |
| Staging host | `ubuntu@49.12.212.170` | Owner assignment / operator report |
| Production host | `ubuntu@49.13.152.39` | Owner assignment; no qualified Matlao deployment reported |
| Staging hostname | `staging.matlao.com` | Intended application origin |
| Staging shop | `staging-headless.matlao.com` | Existing service; preserve |
| Production shop | `headless.matlao.com` | Existing service; preserve |

Successful CI did not publish a registry image or replace the running staging images.
Do not substitute the repository head for either deployed component's source revision.

## 2. Running release and routing

All host values in this section are operator reported and await current readback.

| Component | Source | Immutable manifest |
| --- | --- | --- |
| Web | `b9b44bf5c1d672ef138a686cdf19575140984f56` | `127.0.0.1:5000/matlao-web@sha256:927eadbd0e20d3ac4d02bd414ab2311f7b5953a6c8d7a6417735b5a6aba36287` |
| API / worker | `bddf1a900a6121f10f6a39c6b44415061f20fcfc` | `127.0.0.1:5000/matlao-api@sha256:e647224beb1df0404566a31ef53465ac6a93e3e5dd0dbb7765bea29228021032` |

- Web image ID: `sha256:0df7e1860e5ff313fc1e15b6ae62d74cca7878ad91addcd6f36ec9fe49e7f433`.
- API image ID: `sha256:70293751da95432cf5e7d2804fd18a2b5a3787be9f2342af9a4f3c1891fcc5f2`.
- Compose project: `matlao`; source directory: `/opt/matlao/src`.
- Compose definition: `ops/compose.yml`; override: `/opt/matlao/staging/compose.routing.yml`.
- Protected environment: `/etc/matlao/staging.env`; database volume: `matlao_postgres_data`.
- Web uses `http://matlao-api:3001`; the alias belongs to Matlao's private network.
- Last reported private API address: `172.31.250.4`; this is an observation, not a fixed dependency.
- Only web joins `dokploy-network`; API and PostgreSQL have no host port publication.
- API and worker were recreated for B2 settings; their artifact identity and database were retained.
- Readiness reported HTTP 200 and API revision `bddf1a9`; this endpoint checks database/migrations only.
- Prior reported migrations: `0001_foundation` through `0005_review`; record exact current readback.

The local registry binds to `127.0.0.1:5000`. Its staging image references are not
automatically available on production. Preserve service-name routing across restarts.

## 3. Cloudflare, TLS and tester access

| Setting | Latest operator-reported state | Acceptance still needed |
| --- | --- | --- |
| Stored staging DNS target | `164.132.87.74` | Confirm record type/ID/proxy status; use `49.12.212.170` for retained Traefik ingress, or the dedicated CNAME if Tunnel is selected |
| Zone SSL mode | **Full** | Preserve unrelated hosts; record any exact-host TLS rule |
| Public staging | Previously HTTP 525 | Current browser and origin checks after controlled repair |
| Origin certificate | Traefik default self-signed certificate | For retained Traefik ingress, install/read back the exact-host certificate; record non-use if moving to a private tunnel hop |
| ACME | Existing HTTP-01; no DNS-01 resolver reported | Do not infer successful issuance from resolver configuration |
| Zero Trust | Free plan activated, team `tight-boat-a90d`; $0 at activation, 50 users reported | Subscription activation is not a tester gate |
| Access application | None configured for staging | Record chosen hostname-only gate and actual enforcement |

CSR/key preparation is reported. **Issued certificate existence is unverified.**
Private key location: `/etc/matlao/origin-tls/staging.matlao.com.key` (mode 600 reported).
Expected certificate location: `/etc/matlao/origin-tls/staging.matlao.com.crt`.
The public CSR pasted in the conversation was independently parsed with OpenSSL:
EC public key; CN and sole DNS SAN are `staging.matlao.com`; request verification
returned success. This does not verify issuance or a match to the server-held key.
Do not put the private key into this record, chat, Git or a diagnostic transcript.

- [ ] Read back stored DNS target, record ID/type, proxy state and prior value.
- [ ] Record gate type, exact hostname, policy/rule IDs and approved tester reference.
- [ ] Preserve a tester's return to `/api/auth/callback` without bypassing authentication.
- [ ] Read certificate SAN, issuer, fingerprint, expiry and safe key-match result.
- [ ] Record certificate mount/provider configuration and renewal owner if used.
- [ ] If Tunnel is chosen, record tunnel/image/configuration IDs, Access team/AUD,
  DNS CNAME and proof the old direct Matlao route no longer serves the app.
- [ ] Validate trusted browser TLS and the intended Cloudflare-to-origin validation.
- [ ] Deny unauthorized requests through both the proxied hostname and direct origin.
- [ ] Confirm AccessLobby and both headless shops remain available.

Do not change the entire zone to Full (strict) without qualifying the other origins.
Do not assume a forwarded client-IP header is trustworthy merely because it is present.
Do not make shared firewall/proxy changes to solve a Matlao-only staging gate.

## 4. Active AccessLobby staging application

These activation/readback facts were supplied by the operator. Preserve the existing app.

| Field | Value |
| --- | --- |
| Application UUID | `5ce18982-9c43-4a08-ac8f-0b070cedbd87` |
| Name / client ID | `Matlao staging` / `matlao-staging` |
| State / classification | Active, first-party, hidden, open to authenticated people |
| Review reference | `MATLAO-STAGING-20261209` |
| Activation job | `93d702ae-1948-44b7-b79f-17d80a4cf695`; succeeded 15:40:25 UTC, 9 December 2026 |
| DNS proof name | `_accesslobby-verify.staging.matlao.com`; match recorded |
| Issuer | `https://iam.accesslobby.realjanelove.com/realms/accesslobby-first-party` |
| Identity API | `https://api.accesslobby.realjanelove.com` |
| Callback | `https://staging.matlao.com/api/auth/callback` |
| Logout return | `https://staging.matlao.com/` |
| Client mode | Public; authorization code; PKCE S256; no client secret |
| Token audience | `accesslobby-api` |
| Backchannel logout | Not configured; no qualified Matlao endpoint |

Internal login initiation returned 303. Completed public sign-in is not accepted.
Do not repeat application request, DNS proof, review or private activation.

- [ ] Existing verified user: real callback, peer receipt, admission and local Free account.
- [ ] New user: actual signup and inbox verification, including an existing unverified identity.
- [ ] Separate users: distinct account ownership, no cross-account access or staff escalation.
- [ ] Session: secure cookie, CSRF, repeated-login identity continuity and API restart survival.
- [ ] Logout, provider denial/revocation and bounded session expiry.
- [ ] Record any assisted verification honestly; do not manufacture a verified-email flag.

Auth does not require B2. Begin these checks once HTTPS/tester access works.
Sessions currently last at most one hour or the shorter provider capability lifetime.
Preserve the current authentication encryption key; key rotation is separate planned work.
Production still needs a qualified identity environment and separate application onboarding.

## 5. Private B2 media storage

| Field | Latest operator-reported value |
| --- | --- |
| Bucket | `matlao-staging-media`, private |
| Region | `eu-central-003` |
| Encryption / Object Lock | Encryption enabled; Object Lock disabled |
| Runtime key name | `matlao-staging-runtime`, restricted to this bucket |
| Key capabilities | Unverified; console Read/Write was reported; record exact capability readback |
| Compatibility option | `listAllBucketNames` not enabled, as reported |
| Environment | Five `B2_*` values installed in `/etc/matlao/staging.env` |
| Previous environment | `/etc/matlao/staging.env.pre-b2-20261209` |
| Browser CORS | Origin `https://staging.matlao.com`; PUT/GET/HEAD; header `content-type` |
| CORS source | `ops/b2-cors.staging.json`; actual provider rule must be read back |

The five names are `B2_ENDPOINT`, `B2_REGION`, `B2_BUCKET`, `B2_ACCESS_KEY_ID`
and `B2_SECRET_ACCESS_KEY`. Never add their secret values to this record.
Existing `cetech` buckets were reported unchanged. A production bucket is not required
to qualify staging. Do not infer bucket-administration permission from a console label.

- [ ] Record bucket ID, exact S3 endpoint, key ID, scope, capabilities and expiry if any.
- [ ] Verify private anonymous denial and real browser preflight/PUT from staging.
- [ ] Qualify HEAD, server COPY, worker GET/PUT and cleanup DELETE with the runtime key.
- [ ] Complete image and narration processing to safe renditions; qualify enabled video use.
- [ ] Reuse an owned library asset; refuse foreign completion/private-media access.
- [ ] Check interrupted/expired uploads, invalid media and worker restart behavior.
- [ ] Inspect blocked job counts; provisioning alone does not retry `blocked` jobs.
- [ ] Record incoming-prefix cleanup, version retention, storage alerts and media recovery policy.

Storage capability/readiness flags do not contact B2. Current operating limits are
64 MiB/file, five-minute narration, one-minute video and 1 GiB of original files/account.
Failed reservations retain quota until verified cleanup. There is no complete automatic
garbage collector or self-service media deletion/export. Never expire originals/rendered
using an abandoned-upload lifecycle rule intended only for `incoming/`.

## 6. Publication and participant acceptance

- [ ] Grant the intended verified local reviewer using `scripts/grant-review-role.mjs`.
- [ ] Record identity UUID, role and grant audit/reference; no email-name or plan shortcut.
- [ ] Approve a small genuine fine-locality set with sources and types; test a place request.
- [ ] User A submits image, separate qualifying narration, collection and approved locality.
- [ ] Reviewer supplies accurate transcript and at least 300 grounded article words.
- [ ] Publication/audit/notification persist; user B sees the result on another device.
- [ ] Private context/narration stay private; public narration has its text equivalent.
- [ ] Offering enquiry/reply persists; an unrelated user is denied; report reaches review.
- [ ] Restart preserves records and resumes eligible bounded work without duplication.

This release uses human editorial review. Automatic transcription/AI publication,
public SEO qualification, paid plans, official checkout and organization publishing
are not accepted through these checks. See [LAUNCH-STATUS.md](LAUNCH-STATUS.md) for scope limits.

## 7. Recovery and rollback

Prior empty backup: `matlao-20261209T144019Z.dump`.
SHA256: `2f4ccd7dd4fcfb1d4f3a7e6cdc76ded21322090a11fc57310be8ea01af1a3519`.
Reported disposable restore: approximately two seconds, five migrations, zero accounts/posts.
That evidence contains no user data/media and is not an encrypted off-host recovery system.

- [ ] Back up populated staging, encrypt off-host, retrieve and check checksum.
- [ ] Disposable restore: verify ownership, posts, enquiries, audit and media references.
- [ ] Separately verify recovery of referenced objects, DB roles/grants and protected configuration.
- [ ] Record backup destination reference, retention, schedule, operator and measured recovery time.
- [ ] Set and record acceptable recovery point/time objectives; verify routine backup freshness.

`scripts/backup.sh` makes a local dump/checksum. `scripts/restore-check.sh` uses a
network-isolated disposable database and `--no-owner --no-acl`; it does not restore
restricted roles, media or encryption keys. Never restore the empty dump over new records.

Immediate application rollback uses the current web/API digests in section 2 together
with `/opt/matlao/staging/compose.routing.yml` and a protected snapshot of the current
`/etc/matlao/staging.env`. Record the exact snapshot path before each mutation.
Older fallback: web `127.0.0.1:5000/matlao-web@sha256:86724e0627c74798ff39dd21ca724fe71590acd837d269d203705b0278c6045c`,
override `/opt/matlao/rollback/bddf1a9/compose.routing.yml`, environment `/etc/matlao/staging.env.bddf1a9`.
That older pair predates later auth/storage settings and retains fixed-address routing;
it requires an explicit compatibility decision. Preserve `matlao_postgres_data` and
the current authentication key. Never use `compose down -v` or automatic database rollback.

## 8. Accessible records and protected secrets

Cursor reported these workstation files outside Git:
`C:\Users\Jane\Desktop\Learning 2026\Cursor\matlao-staging-records\2026-12-09-staging-setup.md`
and `b2-staging.env` in the same folder. Both reportedly currently contain the new key.
Keep an accessible nonsecret Markdown copy; remove secret values from that copy.
Keep necessary secrets only in a separately protected environment/vault file with
restricted ACLs and an appropriate encrypted backup; record locations and owners here.
Do not copy those files into Git/chat. Assess actual exposure before deciding rotation.

- [ ] Record owner/permissions and secret-file location without reading secrets into logs.
- [ ] Assign support, moderation, backup, certificate and secret-rotation owners.
- [ ] Record alert destinations for API errors, disk/DB, queue age, reports and backups.
- [ ] Append actual acceptance times, safe evidence links and any remaining blockers.

Retain this record with the accepted release so operations can continue if development pauses.
