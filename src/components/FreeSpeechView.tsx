import { useState, useCallback } from "react";
import type { Language, Level, Topic, ScoreResult } from "../types";
import type { CredentialStatus } from "../types";
import {
  generateFreeTopic,
  scoreFree,
  startRecording,
  stopRecording,
  saveAttempt,
} from "../lib/api";
import { useSettings } from "../hooks/use-settings";
import { TopicCard } from "./TopicCard";
import { RecordButton } from "./RecordButton";
import type { RecordState } from "./RecordButton";
import { ResultsPanel } from "./ResultsPanel";
import type { ToastKind } from "./Toast";
import "./FreeSpeechView.css";

const LANGUAGES: { value: Language; label: string }[] = [
  { value: "en-US", label: "🇺🇸 English (US)" },
  { value: "ja-JP", label: "🇯🇵 Japanese" },
];

const LEVELS: { value: Level; label: string }[] = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
];

interface FreeSpeechViewProps {
  keyStatus: CredentialStatus | null;
  onToast: (kind: ToastKind, text: string) => void;
  onNavigateSettings: () => void;
  onBack: () => void;
}

export function FreeSpeechView({
  keyStatus,
  onToast,
  onNavigateSettings,
  onBack,
}: FreeSpeechViewProps) {
  const { settings, loading: settingsLoading, updateLanguage, updateLevel } =
    useSettings();

  const [topic, setTopic] = useState<Topic | null>(null);
  const [topicLoading, setTopicLoading] = useState(false);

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

  const keysReady =
    keyStatus !== null && keyStatus.azure && keyStatus.claude;

  // Free speech: gate recording on keys + topic (same pattern as PracticeView)
  const canRecord = keysReady && topic !== null;

  const handleNewTopic = useCallback(async () => {
    setTopicLoading(true);
    setResult(null);
    setRecordingWavBase64(undefined);
    setSaved(false);
    setPreviousCombined(undefined);
    try {
      const t = await generateFreeTopic(
        settings.targetLanguage,
        settings.level
      );
      setTopic(t);
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Failed to generate topic"
      );
    } finally {
      setTopicLoading(false);
    }
  }, [settings.targetLanguage, settings.level, onToast]);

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
      const scoreResult = await scoreFree({
        language: settings.targetLanguage,
        level: settings.level,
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
  }, [topic, settings.targetLanguage, settings.level, result, onToast]);

  const handleSave = useCallback(async () => {
    if (!topic || !result) return;
    setSaving(true);
    try {
      await saveAttempt({
        mode: "free_speech",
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

  return (
    <div className="free-speech-view">
      {/* Header */}
      <div className="free-speech-header">
        <button className="free-speech-back-btn" onClick={onBack}>
          ← Home
        </button>
        <h2 className="free-speech-heading">Free Speech</h2>
      </div>

      {/* Keys banner */}
      {keyStatus !== null && !keysReady && (
        <div className="free-speech-banner">
          <span>
            Add your Azure Speech key in Settings (and install the Claude CLI)
            to start.
          </span>
          <button
            className="btn btn--primary free-speech-banner-btn"
            onClick={onNavigateSettings}
          >
            Go to Settings
          </button>
        </div>
      )}

      {/* Controls row */}
      <div className="free-speech-controls">
        <div className="free-speech-selectors">
          <div className="free-speech-field">
            <label
              className="free-speech-label"
              htmlFor="fs-language-select"
            >
              Language
            </label>
            <select
              id="fs-language-select"
              className="free-speech-select"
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

          <div className="free-speech-field">
            <label className="free-speech-label" htmlFor="fs-level-select">
              Level
            </label>
            <select
              id="fs-level-select"
              className="free-speech-select"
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
          onClick={handleNewTopic}
          disabled={topicLoading || !keysReady}
        >
          {topicLoading ? "Generating…" : topic ? "New topic" : "Get topic"}
        </button>
      </div>

      {/* Question card — free speech shows an open question, no TTS */}
      {topic && (
        <TopicCard
          topic={topic}
          /* No onHearSample — free speech has no model reference audio */
        />
      )}

      {/* Empty state */}
      {!topic && !topicLoading && (
        <div className="free-speech-empty">
          <p className="free-speech-empty-text">
            {keysReady
              ? 'Press "Get topic" to receive a question to answer freely.'
              : "Configure your API keys in Settings first."}
          </p>
        </div>
      )}

      {/* Record button */}
      {topic && (
        <div className="free-speech-record-row">
          <RecordButton
            state={recordState}
            disabled={!canRecord}
            onStart={handleStartRecording}
            onStop={handleStopRecording}
          />
        </div>
      )}

      {/* Results — referenceText is the transcript (user's own words) */}
      {result && topic && (
        <div className="free-speech-results">
          <ResultsPanel
            result={result}
            referenceText={result.transcript}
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
