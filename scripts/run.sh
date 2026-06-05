#!/usr/bin/env bash
# Restart the built SpeakMate app for interactive testing.
set -uo pipefail
cd "$(dirname "$0")/.."
APP="src-tauri/target/release/bundle/macos/SpeakMate.app"
BIN="$APP/Contents/MacOS/SpeakMate"

[ -x "$BIN" ] || { echo "Build first: pnpm tauri build"; exit 1; }

# Stop any running instance.
pkill -x SpeakMate 2>/dev/null || true
pkill -x speakscore 2>/dev/null || true
sleep 1

# Strip quarantine (locally built, ad-hoc signed) then launch via LaunchServices.
xattr -dr com.apple.quarantine "$APP" 2>/dev/null || true
open "$APP" 2>/tmp/speakmate-open-err.log || true
sleep 3

if pgrep -if "MacOS/SpeakMate" >/dev/null; then
  echo "PASS: SpeakMate launched (GUI) — check your screen."
else
  echo "open did not keep it up; launching binary directly..."
  nohup "$BIN" >/tmp/speakmate-out.log 2>/tmp/speakmate-err.log &
  disown || true
  sleep 2
  if pgrep -if "MacOS/SpeakMate" >/dev/null; then
    echo "PASS: SpeakMate launched directly — check your screen."
  else
    echo "FAIL — stderr:"; cat /tmp/speakmate-err.log 2>/dev/null
    exit 1
  fi
fi
