#!/usr/bin/env bash
# run-tests.sh — discover and run all test suites
#
# Auto-discovers tests/*.test.ts so that adding a new test file never requires
# touching package.json (which causes merge conflicts on develop → main PRs).
#
# No set -e: we handle failures manually via the if/else around the Node runner.
# set -e would kill the script on ((passed++)) when passed=0, since ((0)) is
# falsy in bash arithmetic — and on any individual test failure we want to
# continue running remaining suites, not abort.
set -uo pipefail

# Run from the calling package's directory (supports monorepo workspace packages)
TESTS_DIR="$(cd "${PWD}/tests" && pwd 2>/dev/null)" || {
  echo "No tests/ directory found in $(pwd)"
  exit 1
}

shopt -s nullglob
test_files=("$TESTS_DIR"/*.test.ts)
if [[ ${#test_files[@]} -eq 0 ]]; then
  echo "No required *.test.ts suites found in $TESTS_DIR"
  exit 1
fi

passed=0
failed=0
failed_files=()

for test_file in "${test_files[@]}"; do
  echo ""
  echo "▶  $(basename "$test_file")"
  if node --import tsx "$test_file"; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    failed_files+=("$(basename "$test_file")")
  fi
done

echo ""
echo "══════════════════════════════════════════════════════"
echo "Test run complete: $passed passed, $failed failed"
echo "══════════════════════════════════════════════════════"

if [[ ${#failed_files[@]} -gt 0 ]]; then
  echo ""
  echo "Failed suites:"
  for f in "${failed_files[@]}"; do
    echo "  ❌ $f"
  done
  exit 1
fi
