# Matlao

## Continue work

Start with [AGENTS.md](AGENTS.md), then the [master memory](docs/handoff/README.md),
[implementation status](docs/handoff/IMPLEMENTATION_STATUS.md) and [decisions](docs/handoff/DECISIONS_LOG.md), in that order.
Read and update the same files on the working branch. The [next-agent handoff](docs/handoff/README.md#mandatory-instructions-for-the-next-ai-agent)
is ready to paste into a fresh session.

## Where to work

This branch is the repository entrance. The implementation and the only live tracker are on
[`feat/production-foundation`](https://github.com/WB-DevWorld/ContentDomains/tree/feat/production-foundation).
Follow the three links above to their working copies. Obtain the latest revision and read its
[AGENTS.md](https://github.com/WB-DevWorld/ContentDomains/blob/feat/production-foundation/AGENTS.md) and memory before making changes. Preserve local edits and never reset a checkout to switch branches.
If this branch now contains the integrated application, verify the merge and use its local instructions.

## Original project brief

Matlao is a social PWA for visual inspiration, narrated posts and relevant local offerings. Hair is its first content domain.

Implementation is being prepared from the reviewed Matlao Next.js v4 frontend. The integration branch will contain the server, persistence, deployment configuration and verification evidence.

## Release status

Repository initialization is not a production release. Real AccessLobby login, persistent cross-device publishing, storage and recovery must be accepted on staging before production rollout. Commercial checkout and paid discovery remain unavailable until their integrations and terms are ready.

## Engineering direction

Next.js, NestJS, PostgreSQL, durable background work, AccessLobby-only authentication, and Backblaze B2 media storage. Keep stable records and integration contracts for gradual adoption of peer capabilities.
