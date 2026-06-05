import { useState, useCallback, useRef, useEffect } from "react";
import type { Language, Level, RoleplayMessage, PronScores } from "../types";
import type { CredentialStatus } from "../types";
import {
  roleplayOpen,
  roleplayRespond,
  startRecording,
  stopRecording,
  saveAttempt,
} from "../lib/api";
import { useSettings } from "../hooks/use-settings";
import { RecordButton } from "./RecordButton";
import type { RecordState } from "./RecordButton";
import { AiBubble, UserBubble, ThinkingBubble } from "./ChatBubble";
import type { ToastKind } from "./Toast";
import "./RoleplayView.css";

// ── Constants ──────────────────────────────────────────────────────────────

const LANGUAGES: { value: Language; label: string }[] = [
  { value: "en-US", label: "🇺🇸 English (US)" },
  { value: "ja-JP", label: "🇯🇵 Japanese" },
];

const LEVELS: { value: Level; label: string }[] = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
];

// ── Types ──────────────────────────────────────────────────────────────────

interface RoleplayViewProps {
  keyStatus: CredentialStatus | null;
  onToast: (kind: ToastKind, text: string) => void;
  onNavigateSettings: () => void;
  onBack: () => void;
}

/** Rendered conversation entry — AI turn or scored user turn. */
type ConversationEntry =
  | { kind: "ai"; text: string; audioBase64: string }
  | { kind: "user"; text: string; pron: PronScores };

// ── Helpers ────────────────────────────────────────────────────────────────

function playAudio(base64: string): void {
  if (!base64) return;
  try {
    new Audio(`data:audio/mpeg;base64,${base64}`).play().catch(() => {});
  } catch {
    // Silently ignore playback errors — TTS is best-effort.
  }
}

// ── Component ──────────────────────────────────────────────────────────────

export function RoleplayView({
  keyStatus,
  onToast,
  onNavigateSettings,
  onBack,
}: RoleplayViewProps) {
  const { settings, loading: settingsLoading, updateLanguage, updateLevel } =
    useSettings();

  // Conversation state
  const [scenario, setScenario] = useState<string | null>(null);
  const [entries, setEntries] = useState<ConversationEntry[]>([]);
  const [history, setHistory] = useState<RoleplayMessage[]>([]);

  // UI state
  const [starting, setStarting] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [recordState, setRecordState] = useState<RecordState>("idle");

  // Scroll anchor
  const bottomRef = useRef<HTMLDivElement>(null);

  const keysReady = keyStatus !== null && keyStatus.azure && keyStatus.claude;
  const conversationStarted = scenario !== null;

  // Auto-scroll to bottom when entries change or thinking state changes.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [entries, thinking]);

  // ── Start conversation ───────────────────────────────────────────────────

  const handleStart = useCallback(async () => {
    setStarting(true);
    try {
      const result = await roleplayOpen(
        settings.targetLanguage,
        settings.level
      );

      const aiEntry: ConversationEntry = {
        kind: "ai",
        text: result.aiLine,
        audioBase64: result.aiAudioBase64,
      };

      setScenario(result.scenario);
      setEntries([aiEntry]);
      setHistory([{ role: "ai", text: result.aiLine }]);

      // Auto-play opening line
      playAudio(result.aiAudioBase64);
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Failed to start conversation"
      );
    } finally {
      setStarting(false);
    }
  }, [settings.targetLanguage, settings.level, onToast]);

  // ── Record user turn ─────────────────────────────────────────────────────

  const handleStartRecording = useCallback(async () => {
    try {
      await startRecording();
      setRecordState("recording");
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Failed to start recording"
      );
    }
  }, [onToast]);

  const handleStopRecording = useCallback(async () => {
    setRecordState("processing");
    setThinking(true);
    try {
      const recording = await stopRecording();

      const reply = await roleplayRespond({
        language: settings.targetLanguage,
        level: settings.level,
        history,
        wavBase64: recording.wavBase64,
      });

      // Build user entry from reply
      const userEntry: ConversationEntry = {
        kind: "user",
        text: reply.userTranscript,
        pron: reply.pron,
      };

      // Build AI reply entry
      const aiEntry: ConversationEntry = {
        kind: "ai",
        text: reply.aiLine,
        audioBase64: reply.aiAudioBase64,
      };

      // Append both to display entries
      setEntries((prev) => [...prev, userEntry, aiEntry]);

      // Update history for next turn
      const newHistory: RoleplayMessage[] = [
        ...history,
        { role: "user", text: reply.userTranscript },
        { role: "ai", text: reply.aiLine },
      ];
      setHistory(newHistory);

      // Auto-play AI reply
      playAudio(reply.aiAudioBase64);

      // Persist the scored user turn to Stats
      try {
        await saveAttempt({
          mode: "roleplay",
          language: settings.targetLanguage,
          level: settings.level,
          topic: scenario ?? "Roleplay conversation",
          result: {
            transcript: reply.userTranscript,
            pron: reply.pron,
            feedback: null,
            combined: Math.round(reply.pron.pronunciation),
          },
        });
      } catch {
        // Non-fatal — persist failure shouldn't interrupt the conversation.
      }
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Failed to process your response"
      );
    } finally {
      setRecordState("idle");
      setThinking(false);
    }
  }, [
    history,
    settings.targetLanguage,
    settings.level,
    scenario,
    onToast,
  ]);

  // ── End conversation ─────────────────────────────────────────────────────

  const handleEnd = useCallback(() => {
    setScenario(null);
    setEntries([]);
    setHistory([]);
    setRecordState("idle");
    setThinking(false);
    onBack();
  }, [onBack]);

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="roleplay-view">
      {/* Header */}
      <div className="roleplay-header">
        <button className="roleplay-back-btn" onClick={onBack}>
          ← Home
        </button>
        <h2 className="roleplay-heading">Roleplay</h2>
        {conversationStarted && (
          <button
            className="roleplay-end-btn"
            onClick={handleEnd}
            disabled={recordState !== "idle" || thinking}
          >
            End
          </button>
        )}
      </div>

      {/* Keys banner */}
      {keyStatus !== null && !keysReady && (
        <div className="roleplay-banner">
          <span>
            Add your Azure Speech key in Settings (and install the Claude CLI)
            to start.
          </span>
          <button
            className="btn btn--primary roleplay-banner-btn"
            onClick={onNavigateSettings}
          >
            Go to Settings
          </button>
        </div>
      )}

      {/* Pre-start: language/level selectors + Start button */}
      {!conversationStarted && (
        <div className="roleplay-setup">
          <div className="roleplay-selectors">
            <div className="roleplay-field">
              <label className="roleplay-label" htmlFor="rp-language-select">
                Language
              </label>
              <select
                id="rp-language-select"
                className="roleplay-select"
                value={settings.targetLanguage}
                disabled={settingsLoading}
                onChange={(e) => updateLanguage(e.target.value as Language)}
              >
                {LANGUAGES.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="roleplay-field">
              <label className="roleplay-label" htmlFor="rp-level-select">
                Level
              </label>
              <select
                id="rp-level-select"
                className="roleplay-select"
                value={settings.level}
                disabled={settingsLoading}
                onChange={(e) => updateLevel(e.target.value as Level)}
              >
                {LEVELS.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            className="btn btn--primary roleplay-start-btn"
            onClick={handleStart}
            disabled={!keysReady || starting}
          >
            {starting ? "Starting…" : "Start conversation"}
          </button>

          {!keysReady && keyStatus !== null && (
            <p className="roleplay-setup-hint">
              Configure API keys in Settings first.
            </p>
          )}
        </div>
      )}

      {/* Scenario banner */}
      {conversationStarted && scenario && (
        <div className="roleplay-scenario-banner">
          <span className="roleplay-scenario-label">Scene</span>
          <p className="roleplay-scenario-text">{scenario}</p>
        </div>
      )}

      {/* Chat messages */}
      {conversationStarted && (
        <div className="roleplay-chat">
          {entries.map((entry, idx) =>
            entry.kind === "ai" ? (
              <AiBubble
                key={idx}
                text={entry.text}
                audioBase64={entry.audioBase64}
                onReplay={() => playAudio(entry.audioBase64)}
              />
            ) : (
              <UserBubble
                key={idx}
                text={entry.text}
                pron={entry.pron}
              />
            )
          )}

          {thinking && <ThinkingBubble />}

          {/* Scroll anchor */}
          <div ref={bottomRef} />
        </div>
      )}

      {/* Record controls */}
      {conversationStarted && (
        <div className="roleplay-record-row">
          <RecordButton
            state={recordState}
            disabled={!keysReady || thinking}
            onStart={handleStartRecording}
            onStop={handleStopRecording}
          />
        </div>
      )}
    </div>
  );
}
