# Matlao prototype sources

The owner supplied Matlao-Next-PWA-v7.zip on 9 December 2026 and designated it the
latest cumulative prototype. **v7 is the definitive product, visual and interaction
reference for subsequent Matlao frontend work.**

All 276 files from the archive's matlao/ directory are retained unchanged under
v7/. The adjacent v7-manifest.json records the original archive identity and each
file's SHA256. No build output, installed dependencies or inspection edits were
added to that snapshot.

The snapshot is a browser-local reference application. It is outside the root
pnpm apps/* workspace and excluded from production Docker build contexts. It
does not replace the connected frontend or its AccessLobby/database/B2 integration.

Read the [integration map](../../docs/PROTOTYPE-V7-INTEGRATION.md) for the port map. Preserve the live runtime and
adapt behaviour through real API contracts; do not overwrite apps/web with the
snapshot's static-export configuration, account chooser or local data stores.

Archive SHA256:
fc054219d8da33378d2acf6dcd0f6ebd65a1d147c0292b06f7ba1c01d4995d78.
