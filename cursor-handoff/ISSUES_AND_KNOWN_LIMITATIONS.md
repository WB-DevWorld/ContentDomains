# Issues and known limitations

Audit date: 11 December 2026. Nothing in this file was reproduced on the staging host. "Verified" means the contradiction or the code path was read locally.

## Blockers before a public launch

These are product gates, not a suggestion to rebuild infrastructure.

1. A second verified AccessLobby person, with an explicit Cloudflare Access allow, in their own browser. Use them for foreign library denial, private review denial, public visibility of the existing Hair post, and one enquiry or report. Do not share the first member's login. Do not widen the Access policy to a whole domain.
2. Self-service signup: verification start, completion, resend, denial, and return to Matlao. The assisted first member does not prove this.
3. Provider logout and all-app logout. Ordinary local Sign out is a different check and is already operator-reported as passed.
4. Member journeys still marked not run: draft save, reload, recovery, and discard on the live account; likes, saves, comments, and follows.
5. Different-account session recovery. Same-account recovery in the original tab was observed.
6. Production `49.13.152.39`: its own identity application, ingress, storage, backup, and journeys. Staging success does not transfer.
7. Online renewal stays off until refresh replay is proven. Do not turn the flag on to stretch the five-minute session.
8. B2 application key still has broader capability than a runtime key needs (`writeBuckets` is mentioned in the setup narrative). Replace it only with a tested narrower key. Do not revoke the working key first.
9. Third-party attachments cannot be approved. Enquiry between two real people needs an offering the product rules allow with the current quotas (own offering; third-party quota is 0).
10. Terms, privacy, support contact, abuse limits, and a named operator for the public release are recorded as still required in `docs/LAUNCH-STATUS.md`. This audit did not find a legal page that completes that gate.

The original date, 11 December 2026, is a target. The remaining list is the forecast.

## Stale documents (verified by reading them against the setup record)

Trust the latest section of `docs/STAGING-SETUP-RECORD-2026-12-09.md` (heading "Latest follow-up: first v10 repair 267e79c") when a host fact is needed.

| Document | Stale claim | What the latest setup section says |
| --- | --- | --- |
| `docs/LAUNCH-STATUS.md` | Running source `93915bb`, eight migrations | Running source `267e79c`, nine migrations |
| `docs/CURSOR-HANDOFF.md` opening | Updated to `267e79c` and nine migrations | Matches the setup record |
| `docs/CURSOR-HANDOFF.md` image table (about line 72) and the paragraph that calls `93915bb` the live social release (about line 249) | Those sections still describe `93915bb` as current and say eight migrations are applied | `93915bb` is the rollback pair. Digests in that table (`fdc6216e`, `fef982ae`) are the previous images. |
| `docs/STAGING-NEXT-STEPS.md` header | Updated to `267e79c` | Matches |
| `docs/STAGING-NEXT-STEPS.md` sections 7 and 8 | "The next social release adds migration 0008" and "`93915bb` is the running social release" | `0008` and `0009` are already applied. `93915bb` is rollback. |
| `docs/V10-SOCIAL-REPAIR-2026-12-10.md` | Early "Repairs" text still talks about `0008` as unreleased | Later sections and the setup record say `0008` is applied. The file's closing pointer is the setup record. |
| `docs/PROTOTYPE-V10-INTEGRATION.md` | Header matches `267e79c`. The closing paragraph still says the next social release needs migration `0008`. The sequence table still cites editorial web `bb777a8` for step 1. | Step 1 is historical. `0008` is applied. |
| `docs/POST-REPAIR-ACCEPTANCE-2026-12-10.md` | Seven migrations, source `6e29986` | Historical baseline, not the 11 December pin. |
| `docs/VALIDATION.md` | API 63 tests, web 69, dated 9 December 2026 | Historical local run. Current tree has 58 and 116 top-level `test(` calls. Not executed in this audit. |
| `docs/API-CONTRACT.md` | No studio draft, no health routes, no `GET /offerings/:id` | Those routes exist. Implementation wins. |
| `apps/web/README.md` | Connected mode denies `/shop` | `/shop/` renders `ConnectedShelf`. |
| Root `README.md` development section | "Use `AUTH_MODE=disabled` until an approved local callback registration exists" | That boots the API and keeps anonymous `/me` at 401. It does not sign anyone in. Login returns 503 until `AUTH_MODE=accesslobby` and the AccessLobby settings validate. |
| `.cursor/rules/matlao.mdc` before this handoff | Said v8 was the latest reference | `AGENTS.md` says v10. The rule was updated with this handoff so the next agent is not sent to v8. |

Untracked root files `OPERATIONS.md`, `STAGING-SETUP-RECORD-2026-12-09.md`, and `WINDOWS-SSH.md` are not byte-identical to `docs/`. This audit did not line-diff them. Use `docs/`.

## Defects and sharp edges in code

| Issue | Evidence | Severity |
| --- | --- | --- |
| Windows CRLF migration checksums | Verified. Git blob of `0009_post_drafts.sql` is LF and SHA-256 `27c4b2129f8d816a2de3bf3fa423ceb981972d9f98a9e4b506804f664d7fe15f`, which matches the setup record. The working tree file on this machine contains CR LF. `migrate.ts` hashes `readFile` UTF-8 text. There is no `.gitattributes`. A migrate from this checkout against the Linux-applied database throws `Applied migration changed`. A new migration committed from Windows can store different bytes than CI. | High if someone runs migrate against staging from Windows. |
| Ranked feed loads every matching row into Node | `listRankedPosts` in `content.service.ts`. Fine for one post. It will not stay fine for a large catalogue. | Later scale risk. |
| Style filters do not classify | Ranked mode returns an empty page. Search sets `styleAvailable: false`. The uncommitted Explore change still returns posts when a style is selected. | Product gap, not a crash. |
| Third-party attachments are a dead end | Inserted `pending_review`. No code sets `reviewed_by` / `reviewed_at` on `post_attachments`. | Feature appears to exist and never becomes public. |
| Failed uploads keep quota | Comment in `MediaService.begin`. No deleter. | Members can fill 1 GiB with failed rows. |
| Blocked jobs stay blocked | Unknown `jobs.kind` or missing storage. | An operator must edit the database or leave the row. There is no resume route. |
| `?postId=` and `?offeringId=` on media URLs are not authorization | `assetDto` appends them. `MediaService.content` ignores those names. | Do not "fix" privacy by trusting that query string. |
| Drizzle client is unused | Only assignment is `database.ts`. | Dead dependency. Removing it is a lockfile change for the integration owner, not a drive-by. |
| CI `AUTH_MODE=disabled` looks like a bypass | `.github/workflows/verify.yml`. Anonymous `/me` is 401 because `localSession` checks the cookie first. Login is 503. | Do not copy disabled mode into staging. Staging is `accesslobby`, operator-reported. |
| Explore empty state is two different products | Committed API returns no posts without a query. Uncommitted code lists published posts. | Easy to "fix" twice, or to deploy one side only. |
| `auth-complete` in preview | The page uses `useSession`. Preview layout does not mount `SessionProvider`. | Broken if someone opens that URL on a preview build. |
| Home and post routes are outside the no-store header list | `apps/web/next.config.ts` sets `Cache-Control: private, no-store` on `/api`, account, studio, library, explore, shop, and several others. `/` and `/post/` are not in that list. Post metadata is noindex. Whether a shared cache actually stores HTML was not checked in a browser. | Confirm before any public cache. Do not assume the feed or the post page is `no-store`. |
| Ranked and search cursors are not the same shape | Feed cursor is versioned JSON. The uncommitted search cursor uses `encodeCursor` of `published_at` and id. | Do not mix them. |
| Comment list does not hide blocked authors | Engagement audit. Direct post get does hide a block. | A blocked person's comment can still appear on a published post. |
| No `UPDATE accounts` in the API | Plan changes have no path except a manual database edit. | Do not invent a plan endpoint in a UI task. |
| Health ready compares filenames to `schema_migrations` | Adding `0010` without applying it makes the new API image 503. | Expected, and easy to miss. |
| Session about five minutes | Operator-reported provider lifetime. Local default is 3600 seconds and is not what users get. | Do not tell members they have an hour. |
| Full reload loses unsaved files | By design. Draft text can be saved only through `PUT /api/studio/draft`, and that live path is not accepted yet. | Do not promise autosave of `File` objects. |
| Public content URL lifetime is 60 seconds | Signed redirect. A long-lived `<img>` can expire. | Player retry exists for narration. A stalled image after expiry is a known class of failure, not fully handled for every decoder error. |
| `scripts/check-env.mjs` does not require `ACCESSLOBBY_CLIENT_SECRET` | Public PKCE client has no secret. Compose still passes the variable. | Empty is valid for the staging client. A confidential client would need the secret. |
| Smoke test is not a login test | `scripts/smoke.mjs` checks health 200 and anonymous `/me` 401. | A green smoke does not mean AccessLobby works. |
| No ESLint | Nothing fails a style regression except `tsc` and tests. | Typecheck does not catch product-rule violations. |
| Generated `apps/web/AGENTS.md` | Untracked Next.js agent warning. `next dev` rewrites it. | Commit it only with the Next-generated block if the tree should stay clean. Do not treat it as Matlao product rules. |
| `tmp-inspect-ingress.sh` | Untracked. Not reviewed and not run in this audit. | Do not run it until a human reads it. It is not an `ops/` script. |

## Failed or superseded approaches

| Attempt | Outcome |
| --- | --- |
| `91adc57` feed slice | CI run 48584802174 failed in the web build. Repair `919bcee` passed CI 48592417802. Both facts are from docs. This audit did not open the logs. |
| Unverified-email callback | Refused before account creation. Later, the intended member signed in. The refusal is not missing DNS. Procedure: `docs/ACCESSLOBBY-EMAIL-VERIFICATION.md`. |
| Public Matlao Traefik route | Retired. Direct Host/SNI returned 404. Do not put the A record back. |
| Pre-tunnel Compose override | Could restore a public bypass. Historical. |
| Dumps at 00:11 UTC and 12:13 UTC on 10 December, and the encrypted snapshot `20261210T1422ZZ` | Recovery drills or older data. The 14:22 drill restored seven migrations in an isolated database. They are not the live restore target after `0009`. |
| "As closely as the existing API allows" and "Latest" as the name of For you | Withdrawn in the handoff on 10 December 2026. |
| v8 as the latest prototype | Superseded by v10. The shell adaptation commit `890802b` was later superseded by the v10 token slice `06d3821`. |
| Read-only fixture API on `127.0.0.1:4011` | Used for an earlier gallery check. Docs say it was stopped. Do not restart it as production. |
| Frontend exclusion | Prompt-specific. It is not a current pause. |

## Risks

- Two agents editing `content.service.ts` and `Destinations.tsx` will collide with the uncommitted Explore work.
- A documentation-only reading of `LAUNCH-STATUS.md` will deploy or test the wrong image.
- Enabling renewal, commerce, or a second domain "because the schema allows it" skips the gates in [DECISIONS_LOG.md](DECISIONS_LOG.md).
- `compose down -v` deletes `matlao_postgres_data`.
- Changing `AUTH_ENCRYPTION_KEY` makes sealed sessions unreadable. Rotation is not implemented.
- The ranked-feed and search code trusts the viewer id from the session, not from the query. Keep it that way.
- Prototype people names in `actor.ts` will leak into connected UI if a shared component calls `useActor()`.
- Image digests in this folder are copies of the setup record. If the operator moved the pin after 11:05 UTC on 11 December 2026, the setup record's newest section wins. This audit ended without a second host check.

## Not verified

- SSH to either host, image digests on the machine, row counts, and tunnel health
- GitHub Actions run results and current check status
- `pnpm test`, `pnpm verify`, Docker build
- Browser behavior of the uncommitted Explore page
- Whether ffmpeg on a developer machine matches the container
- AccessLobby's actual refresh-token replay policy
- Line-by-line difference of the untracked root doc copies
- Contents of the zip archives in the repository root
- Any secret value. None are copied here.
