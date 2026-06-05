# SpeakMate ← Oumu port — plan

Port oumu's design + functions into SpeakMate (local Tauri app, Azure + Claude CLI, no Go backend).

## Done
- **Design system** — oumu warm-coral palette, Newsreader + Inter (Noto JP fallback), rounded cards, soft shadows. Applied to all views. ✅

## Phases

### Phase 1 — Data foundation (DB) ← in progress
SpeakMate already uses local SQLite. Expand it to power modes + stats.
- `attempts`: add `mode` column (`read_aloud` | `free_speech` | `shadowing` | `roleplay`), default `read_aloud`.
- `save_attempt(mode, …)`; `Attempt.mode`.
- `get_stats() -> Stats` computed from attempts: current streak (consecutive days), total attempts, practiced days, avg score, best score, per-language breakdown, daily activity (date, count, avg) for a heatmap/calendar.
- (Roleplay later: `roleplay_sessions` + `messages` tables.)

### Phase 2 — Home + Onboarding (app shell)
- **Nav** → Home · Stats · Settings (Practice modes launch from Home).
- **Home**: greeting, streak chip, mode cards (Read aloud / Free speech / Shadowing / Roleplay), recent attempts.
- **Onboarding** (first run): welcome → Azure key → mic grant → language/level → first sample read.

### Phase 3 — Stats
- Streak counter, practice calendar/heatmap, totals (attempts, days, avg, best), per-language breakdown, score trend. Replaces the current History tab (history list kept as a section).

### Phase 4 — Extra practice modes
- **Free-speech** (re-add the shelved topic + Claude grammar mode) as a mode.
- **Shadowing** (listen to model in chunks, repeat each).
- **Roleplay** (Claude multi-turn conversation; score each user turn). Stores sessions in DB.

## Future (not now)
- **Hosted backend** (Postgres + auth) so friends use the app without their own Azure/Claude keys — separate large project; mirrors oumu's Go API.

## Contract (Stats — camelCase JSON)
```
Stats { streakDays, totalAttempts, practicedDays, avgScore, bestScore,
        byLanguage: [{ language, attempts, avgScore }],
        daily: [{ date: "YYYY-MM-DD", count, avgScore }] }
Mode = "read_aloud" | "free_speech" | "shadowing" | "roleplay"
```
