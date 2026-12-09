# Matlao prototype sources

The owner supplied Matlao-Next-PWA-v10.zip on 9 December 2026 and identified it
as the latest version. **V10 is the current supplied prototype reference for
connected frontend work.** The owner subsequently clarified that the earlier
frontend exclusion applied only to that particular infrastructure prompt.
Bounded frontend integration may proceed alongside remaining acceptance work.

All 294 files from the archive's matlao/ directory are retained unchanged under
v10/. The adjacent v10-manifest.json records archive identity, per-file SHA256,
the exact comparison with retained v8 and the supplied review identity.

Archive SHA256:
10492fce981ba712e4e98f52af25b726c6590d13e54b7ac65aa001c54d3b91c5.

Compared with v8: 11 added, 66 changed, 217 unchanged and zero removed files.
Dependency declarations and the prototype lockfile are unchanged. V10 includes
historical v9 review material; no separate v9 archive was supplied for comparison.
V7 and v8 snapshots/manifests remain historical and unchanged.

The supplied design review is retained as v10-supplied-review.md and also matches
the archive's docs/REVIEW-v10.md byte-for-byte. Read the
[current integration map](../../docs/PROTOTYPE-V10-INTEGRATION.md) for repeated
source/build checks, actual contract gaps and reconciliation with explicit user
requirements. Private preview/browser claims remain attributed to the supplied
review. Latest-version identification is not final visual or user acceptance.

These browser-local references are outside the root apps/* workspace and excluded
from production Docker contexts. Reference adoption does not change apps/web,
its connected/preview builds, database, runtime dependencies or deployed images.
Preserve real sessions, permissions, media custody, ownership and recovery while
adapting presentation. Do not copy static-export configuration, sample actors,
fictional activity, payment simulations or fixture identities into connected mode.
