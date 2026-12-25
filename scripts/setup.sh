#!/usr/bin/env bash
set -euo pipefail

echo "Setting up AI Wiki Tutor..."

node --version
npm --version

if [[ ! -f package-lock.json ]]; then
  echo "package-lock.json is missing. Run this script from the repository root."
  exit 1
fi

npm ci
npm run postinstall
npm run typecheck
npm test
npm run build

echo "Setup complete."
