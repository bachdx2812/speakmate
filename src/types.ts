// Shared types — the integration contract between the Rust core and the React UI.
// Rust structs serialize to these shapes via `#[serde(rename_all = "camelCase")]`.

export type Language = "en-US" | "ja-JP";
export type Level = "beginner" | "intermediate" | "advanced";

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
  createdAt: string; // RFC3339
  language: Language;
  level: Level;
  topic: string;
  transcript: string;
  pron: PronScores;
  feedback: Feedback | null; // null in read-aloud mode (pronunciation only)
  combined: number;
}
