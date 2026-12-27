# Security policy

This repository is public (owner decision M-141, 21 December 2026). Anything committed here can be read, copied and kept by anyone, including its full git history.

## Reporting a vulnerability

Email **support@matlao.com** with "Security" in the subject. Describe the problem, the steps to reproduce it and the affected address or file. Please do not open a public GitHub issue or pull request for a vulnerability, do not access other people's data, and do not run tests that degrade the service for others. We answer as soon as we can and tell you when it is fixed.

## Never commit

- Secrets of any kind: API keys, tokens, passwords, passphrases, private keys, webhook secrets, DSNs with keys, `.env` files with real values. Use placeholders such as `REPLACE_ME`; real values live only in each server's env file and the owner's private operations record.
- Server addresses, SSH user names and key file names, internal admin, monitoring or error-tracking hostnames, registry addresses, bucket and key names, tunnel, account or application identifiers, and the layout of the shared production server.
- Databases, dumps, backups, customer media or any member's personal data.
- Local machine paths, user names and folder names from anyone's computer.
- The owner's personal name, handles or personal contact details (the repository says "the owner"), and anything personal from private conversations. New entries record decisions in paraphrase, not as transcripts or quotes; the owner's product decisions quoted for the record in existing entries are allowed.

Public product hostnames (for example `matlao.com`, `staging.matlao.com`, `media.matlao.com`) and the business contact details on the published legal pages are fine.

## Repository settings (owner to enable)

**On since 26 December 2026:** secret scanning, push protection, which refuses a push that holds a known kind of secret, vulnerability alerts and Dependabot security updates. They are in Settings › Code security. `scripts/github/apply-repo-settings.sh --security --apply` with an admin sign-in sets them again and changes nothing else (M-172).

## What git history still holds

On 21 December 2026 (M-141) the current files were cleaned. Git history was **not** rewritten: rewriting it is destructive for every clone, open pull request and fork, and copies may already exist outside GitHub. Older commits therefore still contain the removed text. Treat these categories as already known and rotate or relocate where it matters:

- The owner's local folder paths and Windows folder names.
- The owner's personal first name in a few decision records.
- The SSH administrator user name used on the staging and production servers.
- The hostnames of the owner's monitoring (Grafana) and error-tracking (GlitchTip) servers, the monitoring repository's name and the hosting providers of the servers.
- The host-local image registry address used on staging.
- The staging media bucket name, its runtime key name and other projects' bucket prefix.
- Links into the owner's private ChatGPT library.

None of these is a credential, and no secret was found in the current files (scan of 21 December 2026). If a secret is ever committed, rotate it first; removing it from the files does not remove it from history.
