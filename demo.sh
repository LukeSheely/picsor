#!/usr/bin/env bash
# Start the PicsOr demo and open it in your browser.
#
#   ./demo.sh          sample tasks, no AI
#   ./demo.sh live     five real pi agents at once (uses your pi account)
#   ./demo.sh live 2   only two agents
#
# Press Ctrl+C to stop. The demo's data is deleted when it stops.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

usage() { sed -n '4,6s/^# *//p' "$0"; exit "${1:-0}"; }

case "${1:-}" in
  "")   program=(server/main.ts --demo) ;;
  live) [[ "${2:-5}" =~ ^[1-5]$ ]] || usage 1
        command -v pi >/dev/null || { echo "The live demo needs pi. Try ./demo.sh for the version without AI."; exit 1; }
        program=(demo/live.ts "${2:-5}") ;;
  -h|--help) usage ;;
  *)    usage 1 ;;
esac

node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 24 || (a === 24 && b >= 12) ? 0 : 1)' 2>/dev/null \
  || { echo "PicsOr needs Node 24.12 or newer."; exit 1; }

if [[ ! -d node_modules ]]; then
  echo "First run: installing packages..."
  npm ci --silent
fi
# Does nothing if the browser is already there.
npx playwright install chromium --only-shell >/dev/null
npm run --silent build >/dev/null

open_link() {
  if command -v open >/dev/null; then open "$1"
  elif command -v xdg-open >/dev/null; then xdg-open "$1" >/dev/null 2>&1
  fi || true
}

# Show the demo's output, and open each login link as it appears.
# The reader ignores Ctrl+C so the demo can finish deleting its data first.
node --disable-warning=ExperimentalWarning "${program[@]}" | (
  trap '' INT
  while IFS= read -r line; do
    echo "$line"
    if [[ "$line" =~ http://picsor\.localhost[^[:space:]]+ ]]; then open_link "${BASH_REMATCH[0]}"; fi
  done
)
