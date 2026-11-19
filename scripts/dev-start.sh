#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

echo "==> git checkout main"
git checkout main
echo "==> git pull"
git pull
echo "==> pnpm install"
pnpm install
echo "==> pnpm build"
pnpm build
echo "==> pnpm dev"
pnpm dev
