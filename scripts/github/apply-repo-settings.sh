#!/usr/bin/env bash
# One-time GitHub settings for WB-DevWorld/ContentDomains (M-138, M-141). Run by the owner, or by
# an agent on the owner's computer with her approval, with a gh login that has admin rights:
#   bash scripts/github/apply-repo-settings.sh            # shows what it would do
#   bash scripts/github/apply-repo-settings.sh --apply    # applies it
#   bash scripts/github/apply-repo-settings.sh --security --apply   # only secret scanning, push
#                                                         protection and Dependabot fixes: it
#                                                         stops no pull request, so it can go first
# Order for the rest (M-172): main must have governance-signal.yml and governance.yml, and one pull
# request must show the statuses "Owner approval" and "Second review". Open pull requests get
# them at their next commit or label, or by hand: Actions > Governance > Run workflow.
# It is safe to run again: it updates the same ruleset by name.
# What it sets:
#   - main: changes only through pull requests; no force-push or deletion; required checks:
#     verify, journeys, containers (api), containers (web), Quality gate, Project memory, Owner approval,
#     Second review and CodeQL analyze (branches need not be up to date: approvals are tied to
#     exact commits, and requiring updates would demand fresh approvals after every merge);
#   - auto-merge allowed, squash merges, branches deleted after merge;
#   - secret scanning with push protection, and Dependabot security updates.
# No one bypasses the ruleset, admins included: agents act through the owner's admin account, so
# a bypass would let them skip every check. To rescue a stuck release the owner can switch the
# ruleset to "Evaluate" in Settings > Rules for a moment and back.
set -euo pipefail
repo="WB-DevWorld/ContentDomains"
apply=false; security=false
for arg in "$@"; do
  case "$arg" in --apply) apply=true;; --security) security=true;; *) echo "Unknown option $arg" >&2; exit 2;; esac
done

checks='[
  {"context":"verify"},
  {"context":"journeys"},
  {"context":"containers (api)"},
  {"context":"containers (web)"},
  {"context":"gate"},
  {"context":"continuity"},
  {"context":"Owner approval"},
  {"context":"Second review"},
  {"context":"CodeQL analyze"}
]'

ruleset=$(cat <<JSON
{
  "name": "main: reviewed, green and owner-approved where it matters",
  "target": "branch",
  "enforcement": "active",
  "conditions": {"ref_name": {"include": ["~DEFAULT_BRANCH"], "exclude": []}},
  "bypass_actors": [],
  "rules": [
    {"type": "deletion"},
    {"type": "non_fast_forward"},
    {"type": "pull_request", "parameters": {"required_approving_review_count": 0, "dismiss_stale_reviews_on_push": false,
      "require_code_owner_review": false, "require_last_push_approval": false, "required_review_thread_resolution": false,
      "allowed_merge_methods": ["squash"]}},
    {"type": "required_status_checks", "parameters": {"strict_required_status_checks_policy": false,
      "required_status_checks": $checks}}
  ]
}
JSON
)

scanning='"security_and_analysis":{"secret_scanning":{"status":"enabled"},"secret_scanning_push_protection":{"status":"enabled"},
  "dependabot_security_updates":{"status":"enabled"}}'
settings="{\"allow_auto_merge\":true,\"allow_squash_merge\":true,\"delete_branch_on_merge\":true,
  $scanning}"
if $security; then settings="{$scanning}"; fi

if ! $apply; then
  echo "Would PATCH repos/$repo with:"; echo "$settings"
  if $security; then echo "Run with --security --apply to make these changes."; exit 0; fi
  echo "Would create or update the ruleset:"; echo "$ruleset"
  echo "Run with --apply to make these changes."
  exit 0
fi

# Dependabot security updates need vulnerability alerts switched on first.
gh api -X PUT "repos/$repo/vulnerability-alerts" >/dev/null
gh api -X PATCH "repos/$repo" --input - <<<"$settings" >/dev/null
if $security; then echo "Secret scanning, push protection and Dependabot security updates are on."; exit 0; fi
echo "Repository settings applied (auto-merge, squash, delete merged branches, secret scanning, push protection)."
id=$(gh api "repos/$repo/rulesets" --jq '.[] | select(.name | startswith("main: reviewed")) | .id' | head -1)
if [ -n "$id" ]; then
  gh api -X PUT "repos/$repo/rulesets/$id" --input - <<<"$ruleset" >/dev/null
  echo "Ruleset $id updated."
else
  gh api -X POST "repos/$repo/rulesets" --input - <<<"$ruleset" --jq '"Ruleset \(.id) created."'
fi
for label in "owner-approved:b60205:The owner approved this revision (M-138)" "ai-review-passed:0e8a16:An independent AI review passed this revision (M-138)"; do
  IFS=: read -r name colour description <<<"$label"
  gh api -X POST "repos/$repo/labels" -f name="$name" -f color="$colour" -f description="$description" >/dev/null 2>&1 \
    || gh api -X PATCH "repos/$repo/labels/$name" -f color="$colour" -f description="$description" >/dev/null
done
echo "Labels owner-approved and ai-review-passed ready."
