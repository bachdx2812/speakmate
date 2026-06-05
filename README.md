# SpeakMate 🎙️

Practice **spoken English & Japanese** on your Mac. An AI gives you a sentence, reads it aloud in a native voice, then you read it back and get **per-word pronunciation scoring** — with instant replay so you can hear yourself.

> Native macOS app (Tauri). Installs via Homebrew — no App Store.

## How it works

1. **Get a sentence** — AI generates a short, level-appropriate sentence to read.
2. **Hear the model** — a native voice reads it aloud (auto-plays; tap 🔊 to repeat).
3. **Read it aloud** — press record; a live meter shows your mic is picking you up.
4. **Get scored** — Azure rates your pronunciation (accuracy, fluency, + prosody for English) and colors each word green→red so you see exactly what to fix.
5. **Replay & retry** — ▶ play your own recording, then re-record to beat your score. Every attempt is saved to local history.

English (en-US) and Japanese (ja-JP), beginner → advanced.

## Before you install (you'll need these)

SpeakMate uses your **own** cloud keys — nothing is shared through a server, so each person needs:

| Need | Why | Cost |
|------|-----|------|
| **Apple Silicon Mac** (M1+), macOS 11+ | the build is `aarch64` | — |
| **Azure Speech** resource (key + region) | pronunciation scoring + the model voice | free tier (F0) is plenty |
| **Claude CLI** (Claude Code), logged in | generates the sentences | your Claude subscription |
| A microphone | recording | — |

- Azure Speech key: create a free **Speech** resource at portal.azure.com → copy a **Key** + the **Region** (e.g. `southeastasia`, `eastus`).
- Claude CLI: install Claude Code and run `claude` once to log in.

## Install (Homebrew)

```sh
brew tap bachdx2812/speakmate
brew install --cask speakmate
```

> New Homebrew may warn that the tap isn't "trusted" (it's a personal tap). If the install stops, run:
> ```sh
> HOMEBREW_NO_REQUIRE_TAP_TRUST=1 brew install --cask speakmate
> ```

Update later with `brew upgrade --cask speakmate`. Uninstall with `brew uninstall --cask speakmate`.

## First run

1. Open **SpeakMate** → **Settings**.
2. Paste your **Azure key** + **region** (region defaults to `southeastasia` — change it to match your resource). The **Claude CLI** is auto-detected (shows ✓).
3. Go to **Practice** → pick language + level → **Get sentence**.
4. Grant **microphone** access when asked (first record).

## Troubleshooting

- **"SpeakMate can't be opened"** — the cask auto-strips the Gatekeeper flag; if it still complains: `xattr -dr com.apple.quarantine /Applications/SpeakMate.app`
- **"Microphone captured only silence"** — enable SpeakMate in System Settings › Privacy & Security › Microphone, then relaunch.
- **Azure error / no score** — check the **region** matches your Speech resource exactly (lowercase, no spaces).
- **Claude CLI shows ✗** — install Claude Code and run `claude` once to sign in.

## Privacy

- Your Azure key is stored in a local file (`secrets.json`, `0600`) in the app-data folder — on-device, never synced.
- Audio goes to **Azure** (scoring + voice); the sentence text goes to **Claude** via the local CLI. Practice history is a local SQLite file under `~/Library/Application Support/com.macos.speakmate`. Nothing else leaves your Mac.

## Build from source

```sh
git clone https://github.com/bachdx2812/speakmate
cd speakmate
pnpm install
pnpm tauri dev          # run locally
./scripts/release.sh    # build .app + .dmg, print cask values
```

Toolchain: Node + pnpm, Rust (stable), Xcode command-line tools, `tauri-cli` v2.

## Architecture

```
React UI ──►  Rust core (Tauri)
              cpal mic capture → WAV 16k mono
 Practice ──►   ├─► Claude CLI            → sentence to read
              │ ├─► Azure TTS             → native model voice (MP3)
              │ └─► Azure Speech REST     → scripted pronunciation scores
          ◄──   combine → ScoreResult → SQLite history   (Azure key in a local 0600 file)
```

## License

MIT.
