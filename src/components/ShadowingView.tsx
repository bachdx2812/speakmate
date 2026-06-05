import { useState, useCallback, useRef } from "react";
import type { Language, Level, Topic, ScoreResult } from "../types";
import type { CredentialStatus } from "../types";
import {
  generateTopic,
  synthesizeSentence,
  startRecording,
  stopRecording,
  score,
  saveAttempt,
} from "../lib/api";
import { useSettings } from "../hooks/use-settings";
import { TopicCard } from "./TopicCard";
import { RecordButton } from "./RecordButton";
import type { RecordState } from "./RecordButton";
import { ResultsPanel } from "./ResultsPanel";
import type { ToastKind } from "./Toast";
import "./ShadowingView.css";

const MAX_REPLAYS = 3;

const LANGUAGES: { value: Language; label: string }[] = [
  { value: "en-US", label: "🇺🇸 English (US)" },
  { value: "ja-JP", label: "🇯🇵 Japanese" },
];

const LEVELS: { value: Level; label: string }[] = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
];

interface ShadowingViewProps {
  keyStatus: CredentialStatus | null;
  onToast: (kind: ToastKind, text: string) => void;
  onNavigateSettings: () => void;
  onBack: () => void;
}

export function ShadowingView({
  keyStatus,
  onToast,
  onNavigateSettings,
  onBack,
}: ShadowingViewProps) {
  const { settings, loading: settingsLoading, updateLanguage, updateLevel } =
    useSettings();

  const [topic, setTopic] = useState<Topic | null>(null);
  const [topicLoading, setTopicLoading] = useState(false);

  // Model audio (Azure TTS)
  const [sampleB64, setSampleB64] = useState<string | undefined>(undefined);
  const [sampleLoading, setSampleLoading] = useState(false);
  const [replayCount, setReplayCount] = useState(0);
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);

  const [recordState, setRecordState] = useState<RecordState>("idle");
  const [result, setResult] = useState<ScoreResult | null>(null);
  const [previousCombined, setPreviousCombined] = useState<number | undefined>(
    undefined
  );
  const [recordingWavBase64, setRecordingWavBase64] = useState<
    string | undefined
  >(undefined);

  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const keysReady = keyStatus !== null && keyStatus.azure && keyStatus.claude;
  const canRecord = keysReady && topic !== null;

  // Play (or replay) the model audio; enforce replay cap
  const playSample = useCallback(
    (b64: string, isReplay: boolean) => {
      if (isReplay && replayCount >= MAX_REPLAYS) return;
      if (sampleAudioRef.current) sampleAudioRef.current.pause();
      const audio = new Audio(`data:audio/mpeg;base64,${b64}`);
      sampleAudioRef.current = audio;
      audio.play().catch(() => {});
      if (isReplay) setReplayCount((c) => c + 1);
    },
    [replayCount]
  );

  const handleNewPhrase = useCallback(async () => {
    setTopicLoading(true);
    setResult(null);
    setRecordingWavBase64(undefined);
    setSaved(false);
    setPreviousCombined(undefined);
    setSampleB64(undefined);
    setReplayCount(0);
    try {
      const t = await generateTopic(settings.targetLanguage, settings.level);
      setTopic(t);
      // Auto-fetch + auto-play model audio
      setSampleLoading(true);
      try {
        const b64 = await synthesizeSentence(settings.targetLanguage, t.topic);
        setSampleB64(b64);
        playSample(b64, false); // first auto-play doesn't count against replay cap
      } catch {
        // TTS is optional — ignore; user can still try to shadow
      } finally {
        setSampleLoading(false);
      }
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Failed to generate phrase"
      );
    } finally {
      setTopicLoading(false);
    }
  }, [settings.targetLanguage, settings.level, onToast, playSample]);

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
    if (!topic) return;
    setRecordState("processing");
    try {
      const recording = await stopRecording();
      setRecordingWavBase64(recording.wavBase64);
      // Shadowing uses scripted scoring (same as read-aloud)
      const scoreResult = await score({
        language: settings.targetLanguage,
        topic: topic.topic,
        wavBase64: recording.wavBase64,
      });
      if (result !== null) {
        setPreviousCombined(result.combined);
      }
      setResult(scoreResult);
      setSaved(false);
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Failed to score recording"
      );
    } finally {
      setRecordState("idle");
    }
  }, [topic, settings.targetLanguage, result, onToast]);

  const handleSave = useCallback(async () => {
    if (!topic || !result) return;
    setSaving(true);
    try {
      await saveAttempt({
        mode: "shadowing",
        language: settings.targetLanguage,
        level: settings.level,
        topic: topic.topic,
        result,
      });
      setSaved(true);
      onToast("success", "Attempt saved to history");
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Failed to save attempt"
      );
    } finally {
      setSaving(false);
    }
  }, [topic, result, settings.targetLanguage, settings.level, onToast]);

  const handleReRecord = useCallback(() => {
    setRecordState("idle");
    setResult(null);
    setRecordingWavBase64(undefined);
    setSaved(false);
  }, []);

  const replaysLeft = MAX_REPLAYS - replayCount;

  return (
    <div className="shadowing-view">
      {/* Header */}
      <div className="shadowing-header">
        <button className="shadowing-back-btn" onClick={onBack}>
          ← Home
        </button>
        <h2 className="shadowing-heading">Shadowing</h2>
      </div>

      {/* Keys banner */}
      {keyStatus !== null && !keysReady && (
        <div className="shadowing-banner">
          <span>
            Add your Azure Speech key in Settings (and install the Claude CLI)
            to start.
          </span>
          <button
            className="btn btn--primary shadowing-banner-btn"
            onClick={onNavigateSettings}
          >
            Go to Settings
          </button>
        </div>
      )}

      {/* Controls row */}
      <div className="shadowing-controls">
        <div className="shadowing-selectors">
          <div className="shadowing-field">
            <label className="shadowing-label" htmlFor="sh-language-select">
              Language
            </label>
            <select
              id="sh-language-select"
              className="shadowing-select"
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

          <div className="shadowing-field">
            <label className="shadowing-label" htmlFor="sh-level-select">
              Level
            </label>
            <select
              id="sh-level-select"
              className="shadowing-select"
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
          className="btn btn--secondary"
          onClick={handleNewPhrase}
          disabled={topicLoading || !keysReady}
        >
          {topicLoading ? "Generating…" : topic ? "New phrase" : "Get phrase"}
        </button>
      </div>

      {/* Phrase card + listen-first UX */}
      {topic && (
        <div className="shadowing-listen-block">
          {/* Prominent "Listen to model" button — the key shadowing affordance */}
          <button
            className={`shadowing-listen-btn${sampleLoading ? " shadowing-listen-btn--loading" : ""}${!sampleB64 ? " shadowing-listen-btn--waiting" : ""}`}
            onClick={() => sampleB64 && playSample(sampleB64, true)}
            disabled={sampleLoading || !sampleB64 || replaysLeft <= 0}
            title={
              replaysLeft <= 0
                ? "No replays left — try to record now"
                : `Listen to the model (${replaysLeft} replay${replaysLeft === 1 ? "" : "s"} left)`
            }
          >
            {sampleLoading
              ? "Loading audio…"
              : replaysLeft <= 0
                ? "▶ No replays left"
                : `▶ Listen to model (${replaysLeft} left)`}
          </button>

          {replayCount === 0 && !sampleLoading && sampleB64 && (
            <p className="shadowing-listen-hint">
              Audio played automatically. Replay above, then mimic it below.
            </p>
          )}

          <TopicCard topic={topic} />
        </div>
      )}

      {/* Empty state */}
      {!topic && !topicLoading && (
        <div className="shadowing-empty">
          <p className="shadowing-empty-text">
            {keysReady
              ? 'Press "Get phrase" to hear a native model reading, then mimic it.'
              : "Configure your API keys in Settings first."}
          </p>
        </div>
      )}

      {/* Record button */}
      {topic && (
        <div className="shadowing-record-row">
          <RecordButton
            state={recordState}
            disabled={!canRecord}
            onStart={handleStartRecording}
            onStop={handleStopRecording}
          />
        </div>
      )}

      {/* Results — scripted mode, feedback is null, per-word pronunciation shown */}
      {result && topic && (
        <div className="shadowing-results">
          {/* Secondary listen button in results so user can compare */}
          {sampleB64 && (
            <div className="shadowing-compare-row">
              <button
                className="btn btn--secondary shadowing-compare-btn"
                onClick={() => sampleB64 && playSample(sampleB64, false)}
              >
                🔊 Replay model
              </button>
            </div>
          )}
          <ResultsPanel
            result={result}
            referenceText={topic.topic}
            recordingWavBase64={recordingWavBase64}
            previousCombined={previousCombined}
            onReRecord={handleReRecord}
            onSave={handleSave}
            saved={saved}
            saving={saving}
          />
        </div>
      )}
    </div>
  );
}
