#!/usr/bin/env bash
# Lightweight check that vendor SDK imports stay inside lib/*/impl/.
#
# Run manually or wire into CI. Returns non-zero if any forbidden
# import is found outside the corresponding adapter implementation.
#
# This is a stand-in for an ESLint `no-restricted-imports` rule —
# the project doesn't have ESLint configured today. When ESLint is
# added, replace this with the proper rule (see lib/llm/README.md).

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

fail=0

check() {
  local label="$1"
  local pattern="$2"
  local allowed_path="$3"

  # ripgrep would be nicer but grep -r is everywhere.
  local hits
  hits=$(grep -RIln --include='*.ts' --include='*.tsx' \
    --exclude-dir=node_modules \
    --exclude-dir=.next \
    --exclude-dir=.vercel \
    -E "$pattern" app components lib 2>/dev/null \
    | grep -v "^$allowed_path" || true)

  if [ -n "$hits" ]; then
    echo "✗ $label — found imports outside $allowed_path:"
    echo "$hits" | sed 's/^/    /'
    fail=1
  else
    echo "✓ $label — clean"
  fi
}

echo "Checking adapter boundaries…"
echo

# LLM adapter — only lib/llm/impl/ may import the vendor SDKs directly.
check "lib/llm (server: ai, @ai-sdk/openai)" \
  "from ['\"](ai|@ai-sdk/openai)['\"]" \
  "lib/llm/"

check "lib/llm (client: @ai-sdk/react)" \
  "from ['\"]@ai-sdk/react['\"]" \
  "lib/llm/"

# Future adapters: add checks as they land.
# check "lib/db" "from ['\"]@supabase/" "lib/db/"
# check "lib/realtime" "from ['\"]@liveblocks/" "lib/realtime/"

echo
if [ $fail -ne 0 ]; then
  echo "Boundary violations found. Imports must go through @/lib/<adapter>."
  exit 1
fi
echo "All adapter boundaries clean."
