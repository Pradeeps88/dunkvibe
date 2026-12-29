#!/usr/bin/env bash
# Vercel build for www.dunkvibes.com. The Vercel project builds from this folder (frontend/); the site itself is the
# Angular app in ../web. This installs and builds it with a Node version Angular 22 accepts, then copies the output
# here as .vercel-web (see vercel.json). Nothing in it depends on settings only the Vercel dashboard can change.
set -euo pipefail
cd "$(dirname "$0")"
HERE="$PWD"
WEB="$HERE/../web"

if [ ! -f "$WEB/package.json" ]; then
  echo "ERROR: ../web is not in the build. In Vercel: Project Settings > Build and Deployment > Root Directory," >&2
  echo "turn on 'Include files outside the root directory in the Build Step', then redeploy." >&2
  exit 1
fi

# Angular 22 needs Node ^22.22.3, ^24.15.0 or >=26. If the build machine's Node is older, fetch the current Node 24
# release from nodejs.org (checksum verified) for this build only.
ok_node() {
  node -e '
    const [a, b, c] = process.versions.node.split(".").map(Number);
    const ok = (a === 22 && (b > 22 || (b === 22 && c >= 3))) || (a === 24 && b >= 15) || a >= 26;
    process.exit(ok ? 0 : 1);'
}
if ! ok_node; then
  echo "Node $(node -v) is too old for Angular 22; fetching the latest Node 24 for this build"
  ARCH=$(uname -m); case "$ARCH" in x86_64) ARCH=x64;; aarch64) ARCH=arm64;; esac
  BASE=https://nodejs.org/dist/latest-v24.x
  SUMS=$(curl -fsSL "$BASE/SHASUMS256.txt")
  FILE=$(printf '%s\n' "$SUMS" | grep -oE "node-v24\.[0-9]+\.[0-9]+-linux-$ARCH\.tar\.gz" | head -1)
  TMP=$(mktemp -d)
  curl -fsSL "$BASE/$FILE" -o "$TMP/$FILE"
  (cd "$TMP" && printf '%s\n' "$SUMS" | grep " $FILE\$" | sha256sum -c -)
  tar -xzf "$TMP/$FILE" -C "$TMP"
  export PATH="$TMP/${FILE%.tar.gz}/bin:$PATH"
fi
echo "Building with Node $(node -v), npm $(npm -v)"

export NG_CLI_ANALYTICS=false CI=1
cd "$WEB"
npm ci --no-audit --no-fund
npm run build
rm -rf "$HERE/.vercel-web"
cp -R dist/web/browser "$HERE/.vercel-web"
echo "Output: $(find "$HERE/.vercel-web" -type f | wc -l) files"
