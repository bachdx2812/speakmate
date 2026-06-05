# SpeakMate

Speak. Score. Improve. A native macOS app for practising **spoken English and Japanese**.

Press record, answer an AI-generated prompt, and get scored on **pronunciation** (Azure Speech) and **grammar / word choice** (Claude) — with a corrected sentence and a re-record loop to beat your last score. Every attempt is saved locally so you can watch your progress.

> Built with Tauri (Rust core + web UI). Distributed via Homebrew — no App Store.

## Features

- **Free-speech practice** — the app generates a topic; you speak ~20s about it.
- **Pronunciation scoring** — Azure unscripted assessment: accuracy, fluency, per-word coloring (+ prosody for English).
- **Grammar coaching** — Claude rates grammar, lists fixes, and rewrites your sentence naturally.
- **Re-record loop** — same topic, try again, see the delta.
- **Progress tracking** — local SQLite history + a trend chart.
- **English (en-US) and Japanese (ja-JP)**, beginner → advanced.
- **Your keys, your machine** — your Azure key lives in a local file on this Mac; history stays local.

## Requirements

- macOS 11 (Big Sur) or newer.
- A microphone (you'll be asked to grant permission on first record).
- An **Azure Speech** resource (key + region) — for pronunciation assessment.
- The **Claude CLI** (Claude Code) installed locally — no API key needed for topics + grammar feedback.

## Install (Homebrew)

```sh
brew tap <your-gh-user>/speakmate
brew install --cask speakmate
```

First launch: open **Settings**, paste your Azure key + region (the Claude CLI needs no key), then go to **Practice**.

> The app is distributed outside the App Store. If it isn't notarized, the cask
> strips the Gatekeeper quarantine automatically (`postflight`). If you ever see
> "app can't be opened", run: `xattr -dr com.apple.quarantine /Applications/SpeakMate.app`

## Build from source

```sh
git clone https://github.com/<your-gh-user>/speakmate
cd speakmate
pnpm install
pnpm tauri dev        # run locally
./scripts/release.sh  # build .app + .dmg and print cask values
```

Toolchain: Node + pnpm, Rust (stable), Xcode command-line tools, `tauri-cli` v2.

## How it works

```
React UI  ──record──►  Rust core (Tauri)
Practice/             cpal capture → WAV 16k mono
History/   ──score──►        ├─► Azure Speech REST (unscripted pron. assessment) → scores
Settings                     └─► Claude CLI (topic + grammar / correction)      → text
          ◄─results──   combine → ScoreResult → SQLite history   (local file holds Azure key)
```

- **Pronunciation:** audio is POSTed to Azure's short-audio conversation endpoint with a base64 `Pronunciation-Assessment` header (no reference text = unscripted). English returns prosody; Japanese returns accuracy + fluency (prosody is English-only on Azure).
- **Grammar:** the recognized transcript + topic go to your local Claude CLI, which returns a grammar score, a list of corrections, and a rewritten sentence.
- **Recording cap:** ~28s (Azure short-audio REST limit is 30s).

## Privacy

- Your Azure key is stored in a local file (`secrets.json`, 0600) under the app data folder — on-device, never synced.
- Audio is sent to **Azure**; transcript text is sent to **Claude** via the local CLI. Nothing else leaves your machine.
- Practice history is a local SQLite file under `~/Library/Application Support/com.macos.speakmate`.

## License

MIT (or your choice).
