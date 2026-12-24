#!/usr/bin/env bash
# Rebuilds web/vendor/three.bundle.js from npm. Only needed to update three.js:
# the bundle is committed, and building the game needs neither npm nor Node.js.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
npm init -y >/dev/null
npm install --no-audit --no-fund "three@${THREE_VERSION:-0.188.0}" "esbuild@${ESBUILD_VERSION:-0.28.2}" >/dev/null
cp "$here/three-entry.js" entry.js
npx esbuild entry.js --bundle --format=esm --minify --legal-comments=eof --outfile="$here/../web/vendor/three.bundle.js"
cp node_modules/three/LICENSE "$here/../web/vendor/THREE-LICENSE.txt"
