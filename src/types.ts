// Shared types — the integration contract between the Rust core and the React UI.
// Rust structs serialize to these shapes via `#[serde(rename_all = "camelCase")]`.

export type Language = "en-US" | "ja-JP";
export type Level = "beginner" | "intermediate" | "advanced";
export type Mode = "read_aloud" | "free_speech" | "shadowing" | "roleplay";

export interface LanguageStat {
  language: Language;
  attempts: number;
  avgScore: number;
}

export interface DailyStat {
  date: string; // "YYYY-MM-DD"
  count: number;
  avgScore: number;
}

// Aggregate progress stats, computed from saved attempts.
export interface Stats {
  streakDays: number; // consecutive days (up to today) with >=1 attempt
  totalAttempts: number;
  practicedDays: number;
  avgScore: number;
  bestScore: number;
  byLanguage: LanguageStat[];
  daily: DailyStat[]; // chronological, for a calendar/heatmap + trend
}

// --- Roleplay mode: multi-turn conversation with an AI partner ---
export interface RoleplayMessage {
  role: "ai" | "user";
  text: string;
}
export interface RoleplayOpen {
  scenario: string; // short context shown to the learner (English)
  aiLine: string; // AI's opening line, in the target language
  aiAudioBase64: string; // TTS of aiLine (MP3); "" if TTS failed
}
export interface RoleplayReply {
  userTranscript: string; // what Azure heard the learner say
  pron: PronScores; // pronunciation score of the learner's turn
  aiLine: string; // AI's next line, in the target language
  aiAudioBase64: string;
}

export interface Settings {
  targetLanguage: Language;
  level: Level;
  azureRegion: string; // e.g. "southeastasia"
  claudeModel: string; // optional override (e.g. "haiku", "sonnet"); "" = CLI default
}

export interface CredentialStatus {
  azure: boolean; // Azure Speech key present in local store
  claude: boolean; // local Claude CLI detected (used instead of an OpenAI key)
}

// Read-aloud prompt: an AI-generated sentence the user reads out loud.
export interface Topic {
  topic: string; // the sentence to read aloud
  hint: string; // short gloss: romaji (ja-JP) or plain meaning (en-US)
}

// Result of recording: base64 WAV (16kHz mono PCM) + duration.
export interface Recording {
  wavBase64: string;
  durationMs: number;
}

// Per-word pronunciation detail from Azure.
export interface WordScore {
  word: string;
  accuracy: number; // 0-100
  errorType: string; // "None" | "Mispronunciation" | "Omission" | "Insertion"
}

// Azure pronunciation assessment, normalized. Prosody is null for ja-JP (en-US only).
export interface PronScores {
  accuracy: number; // 0-100
  fluency: number; // 0-100
  completeness: number | null; // null in unscripted mode
  prosody: number | null; // null for ja-JP
  pronunciation: number; // overall, 0-100
  words: WordScore[];
}

export interface GrammarError {
  original: string;
  correction: string;
  explanation: string;
}

// Claude text feedback.
export interface Feedback {
  grammarScore: number; // 0-100
  overallComment: string;
  errors: GrammarError[];
  correctedText: string; // improved version of what the user said
  tips: string[];
}

// Combined result of one scoring pass (Azure + Claude).
export interface ScoreResult {
  transcript: string; // what Azure heard
  pron: PronScores;
  feedback: Feedback | null; // null in read-aloud mode (pronunciation only)
  combined: number; // weighted overall 0-100
}

// A persisted practice attempt.
export interface Attempt {
  id: number;
  mode: Mode;
  createdAt: string; // RFC3339
  language: Language;
  level: Level;
  topic: string;
  transcript: string;
  pron: PronScores;
  feedback: Feedback | null; // null in read-aloud mode (pronunciation only)
  combined: number;
}
