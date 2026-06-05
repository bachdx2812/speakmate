#!/usr/bin/env bash
# Launch the built binary briefly to confirm it starts without crashing, then quit.
set -uo pipefail
cd "$(dirname "$0")/.."
BIN="src-tauri/target/release/bundle/macos/SpeakMate.app/Contents/MacOS/SpeakMate"

[ -x "$BIN" ] || { echo "FAIL: binary not found at $BIN (run 'pnpm tauri build' first)"; exit 1; }

echo "Launching SpeakMate ..."
"$BIN" >/tmp/speakmate-out.log 2>/tmp/speakmate-err.log &
PID=$!
sleep 5

if kill -0 "$PID" 2>/dev/null; then
  echo "PASS: SpeakMate running (pid $PID) — no startup crash."
  kill "$PID" 2>/dev/null; sleep 1; kill -9 "$PID" 2>/dev/null
  exit 0
else
  echo "FAIL: SpeakMate exited early. stderr:"
  cat /tmp/speakmate-err.log
  exit 1
fi
