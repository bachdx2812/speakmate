// Typed wrappers around Tauri `invoke`. This file IS the command contract:
// every function maps 1:1 to a `#[tauri::command]` in src-tauri/src/commands.rs.
import { invoke } from "@tauri-apps/api/core";
import type {
  Settings,
  CredentialStatus,
  Topic,
  Recording,
  ScoreResult,
  Attempt,
  Language,
  Level,
} from "../types";

// --- Settings & credentials ---

export const getSettings = (): Promise<Settings> => invoke("get_settings");

export const saveSettings = (settings: Settings): Promise<void> =>
  invoke("save_settings", { settings });

export const getCredentialStatus = (): Promise<CredentialStatus> =>
  invoke("get_credential_status");

// Only the Azure Speech key is stored locally on this Mac. The text model
// is the local Claude CLI, which needs no key. Empty/undefined leaves it unchanged.
export const saveCredentials = (args: {
  azureKey?: string;
}): Promise<void> => invoke("save_credentials", args);

// Trigger the macOS microphone permission prompt up-front (opens the mic briefly).
export const requestMicrophonePermission = (): Promise<void> =>
  invoke("request_microphone_permission");

// --- Practice flow ---

export const generateTopic = (
  language: Language,
  level: Level
): Promise<Topic> => invoke("generate_topic", { language, level });

// Synthesize a native model reading of the sentence via Azure TTS. Returns base64 MP3.
export const synthesizeSentence = (
  language: Language,
  text: string
): Promise<string> => invoke("synthesize_sentence", { language, text });

export const startRecording = (): Promise<void> => invoke("start_recording");

export const stopRecording = (): Promise<Recording> => invoke("stop_recording");

// Runs Azure pronunciation assessment + Claude grammar feedback, returns combined result.
export const score = (args: {
  language: Language;
  level: Level;
  topic: string;
  wavBase64: string;
}): Promise<ScoreResult> => invoke("score", args);

// --- History ---

export const saveAttempt = (args: {
  language: Language;
  level: Level;
  topic: string;
  result: ScoreResult;
}): Promise<number> => invoke("save_attempt", args);

export const listAttempts = (limit: number): Promise<Attempt[]> =>
  invoke("list_attempts", { limit });

export const getAttempt = (id: number): Promise<Attempt> =>
  invoke("get_attempt", { id });
