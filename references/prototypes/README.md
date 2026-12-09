# Matlao prototype sources

The owner supplied Matlao-Next-PWA-v8.zip on 9 December 2026 as the latest cumulative
prototype. **V8 is the active product, visual and interaction reference for
subsequent frontend work.** The owner has not run the previous combined staging
and v7 integration prompt; proceed directly with v8 and its inherited behaviours.

All 283 files from the archive's matlao/ directory are retained unchanged under
v8/. The adjacent v8-manifest.json records archive identity, per-file hashes,
the exact comparison with v7 and the separately supplied assessment identity.
No build output, dependencies or inspection edits are included in the snapshot.

Archive SHA256:
84c5c41e6132de2e19fd511622d06946f14f5d13d9d4dc23c55ff4485b6802be.

The supplied v8-design assessment is retained byte-for-byte as
v8-supplied-review.md. Treat it as supplied release evidence and recommendations;
read docs/PROTOTYPE-V8-INTEGRATION.md for independently repeated checks, current
contract gaps and reconciliation with explicit product requirements. Its old
repository inspection and private-site/browser claims are not fresh host checks.

V7 and v7-manifest.json remain historical, with all 276 source files unchanged.
The v8 archive adds 7 files, changes 41, retains 235 unchanged and removes none.
Its dependency declarations and lockfile are unchanged from v7.

These browser-local references are outside the root pnpm apps/* workspace and
excluded from production Docker build contexts. Importing a reference does not
replace apps/web, upgrade the existing preview or deploy the connected frontend.

Read the [current integration map](../../docs/PROTOTYPE-V8-INTEGRATION.md).
Preserve real sessions, ownership, private media, database records and runtime
configuration. Use presentation components through actual contracts rather than
copying static-export configuration, fixture identities or local stores.
