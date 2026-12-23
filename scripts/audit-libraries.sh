#!/usr/bin/env bash
# Checks every library this repository locks, development tools included, for known vulnerabilities.
# Every project is reported before the script fails, so one finding does not hide the next.
set -uo pipefail
cd "$(dirname "$0")/.."
failed=0

while read -r lock; do
  project=$(dirname "$lock")
  if ! report=$(uv audit --locked --directory "$project" 2>&1); then
    printf '\n%s\n%s\n' "$project" "$report"
    failed=1
  fi
done < <(git ls-files '*uv.lock')

# Lower levels need a judgement whether we use the affected part, so they are listed but do not fail.
pnpm audit --audit-level high || failed=1

[ "$failed" = 0 ] && echo 'No known vulnerability that needs action.'
exit "$failed"
