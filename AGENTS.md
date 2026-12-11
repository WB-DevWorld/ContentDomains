# Matlao engineering instructions

## NON-NEGOTIABLE: PROJECT MEMORY PROTOCOL

Before performing any project-related task, locate and read this root `AGENTS.md`, then read these files in order.

1. [Master project memory](docs/handoff/README.md)
2. [Implementation status](docs/handoff/IMPLEMENTATION_STATUS.md)
3. [Decision history](docs/handoff/DECISIONS_LOG.md)

These files are the project's persistent knowledge base and shared source of truth. Every AI agent, including ChatGPT, Codex, Cursor and Claude, and every human handing work over must use the same repository files. A request to “continue” starts this protocol.

- **Start.** Verify the repository, branch, current revision, local changes and any parallel work. Follow the master file's SESSION START. Inspect relevant code, tests and recent decisions before acting. Reconcile incoming changes against the current branch. Do not repeat accepted work or assume access to earlier conversations.
- **During work.** Keep the implementation aligned with recorded decisions. Update `IMPLEMENTATION_STATUS.md` as facts or tasks change. Append significant choices, reasons and supersessions to `DECISIONS_LOG.md` when made. Update the master `README.md` when knowledge, architecture or operating instructions change. Preserve history. Flag contradictions with evidence. Never invent decisions, history or results.
- **Before ending.** Follow SESSION END. Save changes and update project memory in the repository. Record work and paths, evidence, failures, unverified scope, remaining tasks, blockers, decisions and the exact next action. Verify the saved diff. Hand over the branch and revision with the mandatory next-agent instructions. Never maintain a competing chat, editor or private memory.
- **Access limits.** If current files are unavailable, obtain them through the checkout, connector or a current export. Request the latest files if necessary before assuming contents or editing. If unable to write, state that explicitly and provide a complete patch against the identified revision or full updated files. Report it as unapplied. Never claim a repository update from a suggestion, local draft or failed write.

**No project session is considered properly handed over until its persistent memory has been updated.**

## Where to work

This branch is the repository entrance. The implementation and the only live tracker are on
[`feat/production-foundation`](https://github.com/WB-DevWorld/ContentDomains/tree/feat/production-foundation).
Follow the three links above to their working copies. Obtain the latest revision and read its
[AGENTS.md](https://github.com/WB-DevWorld/ContentDomains/blob/feat/production-foundation/AGENTS.md) and memory before making changes. Preserve local edits and never reset a checkout to switch branches.
If this branch now contains the integrated application, verify the merge and use its local instructions.
