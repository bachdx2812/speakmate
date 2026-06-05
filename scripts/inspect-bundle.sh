#!/usr/bin/env bash
# Inspect the built .app/.dmg: mic permission string, entitlements, signature,
# and the dmg sha256 for the Homebrew cask. Run after `pnpm tauri build`.
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION="$(node -p "require('./package.json').version")"
case "$(uname -m)" in arm64) A=aarch64;; x86_64) A=x64;; *) A="$(uname -m)";; esac

BUNDLE="src-tauri/target/release/bundle"
APP="$BUNDLE/macos/SpeakMate.app"
DMG="$BUNDLE/dmg/SpeakMate_${VERSION}_${A}.dmg"

echo "=== artifacts ==="
ls -lh "$APP" "$DMG" 2>&1 | sed 's#src-tauri/target/release/bundle/##'

echo "=== mic usage string (Info.plist) ==="
plutil -extract NSMicrophoneUsageDescription raw "$APP/Contents/Info.plist" 2>&1 || echo "MISSING NSMicrophoneUsageDescription"

echo "=== bundle id / name ==="
plutil -extract CFBundleIdentifier raw "$APP/Contents/Info.plist"
plutil -extract CFBundleName raw "$APP/Contents/Info.plist"

echo "=== entitlements ==="
codesign -d --entitlements :- "$APP" 2>/dev/null | plutil -p - 2>/dev/null || echo "(none / unsigned)"

echo "=== signature ==="
codesign -dvv "$APP" 2>&1 | grep -E 'Identifier=|Signature=|Authority=' || echo "(ad-hoc / unsigned)"

echo "=== dmg sha256 (paste into cask) ==="
shasum -a 256 "$DMG" | awk '{print $1}'
