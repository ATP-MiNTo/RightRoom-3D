#!/usr/bin/env bash
# Production start: build when the source changed, then serve the build on 127.0.0.1.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

if ! command -v node >/dev/null 2>&1; then
  echo "RightRoom-3D: Node 22 or newer is needed. See https://nodejs.org/" >&2
  exit 1
fi
exec node scripts/start.mjs "$@"
