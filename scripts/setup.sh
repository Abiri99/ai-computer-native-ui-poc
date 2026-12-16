#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  echo 'Install Node 22.13 or newer on the Node 22 line (includes npm), then rerun setup.' >&2
  exit 1
fi
node -e 'const [major, minor] = process.versions.node.split(".").map(Number); if (!(major === 22 && minor >= 13 || major === 24 && minor >= 3 || major >= 26)) { console.error("Use Node 22.13+ on Node 22, 24.3+ on Node 24, or Node 26+."); process.exit(1) }'
npm ci --no-fund
npm run check
printf '\nSetup passed. Keep two terminals open in the project folder:\n  1. npm run ui\n  2. npm run ios   (or npm run android)\n'
