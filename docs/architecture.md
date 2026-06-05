# SpeakMate — Architecture & Decisions

Native macOS speaking-practice app (English/Japanese). Tauri v2 (Rust core + React/TS UI). Distributed via Homebrew Cask, not the App Store.

## Decisions (from brainstorming)

| Decision | Choice | Why |
|---|---|---|
| Stack | Tauri v2 (Rust + React-TS) | Small native bundle, clean Homebrew cask, web UI velocity |
| Practice mode | Free-speech, unscripted | Natural speaking practice, not read-aloud drills |
| Prompt source | Claude-generated topic | Focused practice + context for grammar judging |
| Pronunciation | Azure Speech REST (unscripted) | User already has Azure; first-class assessment |
| Grammar/content | Claude (local CLI) | Works for both en/ja; Azure content/prosody is en-US-only |
| Audio capture | Rust `cpal` → WAV 16k mono | Exact Azure format, no transcode, avoids WKWebView mic quirks |
| History | Local SQLite | Progress tracking, offline, private |
| Secrets | Local file (0600) in app-data | No keychain prompts (unsigned app); on-device only |

## Data flow (one cycle)

pick lang+level → `generate_topic` (Claude CLI) → `start_recording`/`stop_recording` (cpal → WAV) → `score` = Azure pronunciation REST (transcript + accuracy/fluency/[prosody en-US]) + Claude grammar (score + errors + corrected sentence) → combined ScoreResult → re-record loop → `save_attempt` → SQLite → History trend.

## Module map (`src-tauri/src`)

- `models.rs` — shared serde structs (camelCase) = the TS contract.
- `error.rs` — `AppError` (serializable) + `AppResult`.
- `secrets.rs` — local `secrets.json` (0600) store (azure_key only).
- `settings.rs` — settings.json in app-data dir.
- `audio/` — `recorder.rs` (cpal thread + start/stop state), `wav.rs` (mono mix, linear resample→16k, WAV encode).
- `azure/` — `client.rs` (POST + base64 Pronunciation-Assessment header), `types.rs` (Azure PascalCase response parse).
- `llm/` — `client.rs` (resolve + run Claude CLI), `topic.rs`, `feedback.rs` (structured JSON via `claude -p --json-schema`).
- `db/` — `schema.rs` (attempts table), `attempts.rs` (insert/list/get).
- `commands.rs` + `lib.rs` — Tauri command glue + registration + managed RecorderState.

Frontend (`src/`): `types.ts` + `lib/api.ts` (frozen contract) → views Practice / History / Settings, ScoreRing, DiffText, TrendChart (hand-rolled, zero extra deps).

## Key constraints / risks

- **Azure REST: ≤30s audio** → record cap ~28s.
- **Prosody/content = en-US only** → Japanese shows accuracy + fluency; prosody rendered "—".
- **Unscripted STT model** differs from full Azure STT; transcript may be less precise (acceptable for v1; Claude tolerates minor noise).
- **Distribution:** unsigned app → Gatekeeper quarantine; cask `postflight` strips it. Notarization (Apple Dev ID) is the clean path for public release.

## Packaging

`scripts/release.sh` → `pnpm tauri build` → `SpeakMate_<ver>_aarch64.dmg`; prints version + sha256 for `homebrew/Casks/speakmate.rb`. Publish cask in a `homebrew-speakmate` tap.
