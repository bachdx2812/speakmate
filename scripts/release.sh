#!/usr/bin/env bash
# Build SpeakMate.app + .dmg, then print the Homebrew cask values to paste
# into homebrew/Casks/speakmate.rb.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> Installing frontend deps"
pnpm install

echo "==> Building (tauri build)"
pnpm tauri build

ARCH="$(uname -m)"
case "$ARCH" in
  arm64)  DMG_ARCH="aarch64" ;;
  x86_64) DMG_ARCH="x64" ;;
  *)      DMG_ARCH="$ARCH" ;;
esac

VERSION="$(node -p "require('./package.json').version")"
BUNDLE="src-tauri/target/release/bundle"
DMG="${BUNDLE}/dmg/SpeakMate_${VERSION}_${DMG_ARCH}.dmg"

if [[ ! -f "$DMG" ]]; then
  echo "DMG not found at $DMG" >&2
  echo "Bundle contents:" >&2
  ls -R "$BUNDLE" 2>/dev/null || true
  exit 1
fi

SHA="$(shasum -a 256 "$DMG" | awk '{print $1}')"
echo
echo "==> Built: $DMG"
echo "==> Update Casks/speakmate.rb in the bachdx2812/homebrew-tap repo:"
echo "      version \"${VERSION}\""
echo "      sha256 \"${SHA}\""
echo
echo "Then: upload \"$DMG\" to a GitHub release tagged v${VERSION},"
echo "and push the updated cask to bachdx2812/homebrew-tap (Casks/speakmate.rb)."
