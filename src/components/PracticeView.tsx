import { useState, useCallback, useRef } from "react";
import type { Language, Level, Topic, ScoreResult } from "../types";
import type { CredentialStatus } from "../types";
import { generateTopic, synthesizeSentence, startRecording, stopRecording, score, saveAttempt } from "../lib/api";
import { useSettings } from "../hooks/use-settings";
import { TopicCard } from "./TopicCard";
import { RecordButton } from "./RecordButton";
import type { RecordState } from "./RecordButton";
import { ResultsPanel } from "./ResultsPanel";
import type { ToastKind } from "./Toast";
import "./PracticeView.css";

const LANGUAGES: { value: Language; label: string }[] = [
  { value: "en-US", label: "🇺🇸 English (US)" },
  { value: "ja-JP", label: "🇯🇵 Japanese" },
];

const LEVELS: { value: Level; label: string }[] = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
];

interface PracticeViewProps {
  keyStatus: CredentialStatus | null;
  onToast: (kind: ToastKind, text: string) => void;
  onNavigateSettings: () => void;
  onBack?: () => void;
}

export function PracticeView({
  keyStatus,
  onToast,
  onNavigateSettings,
  onBack,
}: PracticeViewProps) {
  const { settings, loading: settingsLoading, updateLanguage, updateLevel } =
    useSettings();

  const [topic, setTopic] = useState<Topic | null>(null);
  const [topicLoading, setTopicLoading] = useState(false);

  const [recordState, setRecordState] = useState<RecordState>("idle");
  const [result, setResult] = useState<ScoreResult | null>(null);
  const [previousCombined, setPreviousCombined] = useState<number | undefined>(undefined);
  // Retained so the user can replay their audio in ResultsPanel
  const [recordingWavBase64, setRecordingWavBase64] = useState<string | undefined>(undefined);

  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  // Model reading (Azure TTS) of the generated sentence
  const [sampleB64, setSampleB64] = useState<string | undefined>(undefined);
  const [sampleLoading, setSampleLoading] = useState(false);
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);

  const playSample = useCallback((b64: string) => {
    if (sampleAudioRef.current) sampleAudioRef.current.pause();
    const audio = new Audio(`data:audio/mpeg;base64,${b64}`);
    sampleAudioRef.current = audio;
    audio.play().catch(() => {});
  }, []);

  const canRecord =
    keyStatus !== null && keyStatus.azure && keyStatus.claude && topic !== null;

  const handleNewTopic = useCallback(async () => {
    setTopicLoading(true);
    setResult(null);
    setRecordingWavBase64(undefined);
    setSaved(false);
    setPreviousCombined(undefined);
    setSampleB64(undefined);
    try {
      const t = await generateTopic(settings.targetLanguage, settings.level);
      setTopic(t);
      // Fetch + auto-play the native model reading (non-fatal if TTS fails).
      setSampleLoading(true);
      try {
        const b64 = await synthesizeSentence(settings.targetLanguage, t.topic);
        setSampleB64(b64);
        playSample(b64);
      } catch {
        // TTS is optional — ignore errors, the user can still read + record
      } finally {
        setSampleLoading(false);
      }
    } catch (err: unknown) {
      onToast("error", err instanceof Error ? err.message : "Failed to generate sentence");
    } finally {
      setTopicLoading(false);
    }
  }, [settings.targetLanguage, settings.level, onToast, playSample]);

  const handleStartRecording = useCallback(async () => {
    try {
      await startRecording();
      setRecordState("recording");
    } catch (err: unknown) {
      onToast("error", err instanceof Error ? err.message : "Failed to start recording");
    }
  }, [onToast]);

  const handleStopRecording = useCallback(async () => {
    if (!topic) return;
    setRecordState("processing");
    try {
      const recording = await stopRecording();
      // Retain the WAV so ResultsPanel can offer audio playback
      setRecordingWavBase64(recording.wavBase64);
      const scoreResult = await score({
        language: settings.targetLanguage,
        topic: topic.topic,
        wavBase64: recording.wavBase64,
      });
      // Keep old combined for delta on re-record
      if (result !== null) {
        setPreviousCombined(result.combined);
      }
      setResult(scoreResult);
      setSaved(false);
    } catch (err: unknown) {
      onToast("error", err instanceof Error ? err.message : "Failed to score recording");
    } finally {
      setRecordState("idle");
    }
  }, [topic, settings.targetLanguage, settings.level, result, onToast]);

  const handleSave = useCallback(async () => {
    if (!topic || !result) return;
    setSaving(true);
    try {
      await saveAttempt({
        mode: "read_aloud",
        language: settings.targetLanguage,
        level: settings.level,
        topic: topic.topic,
        result,
      });
      setSaved(true);
      onToast("success", "Attempt saved to history");
    } catch (err: unknown) {
      onToast("error", err instanceof Error ? err.message : "Failed to save attempt");
    } finally {
      setSaving(false);
    }
  }, [topic, result, settings.targetLanguage, settings.level, onToast]);

  const handleReRecord = useCallback(() => {
    // Keep topic, reset result + audio so the panel disappears until next attempt
    setRecordState("idle");
    setResult(null);
    setRecordingWavBase64(undefined);
    setSaved(false);
  }, []);

  const keysReady = keyStatus !== null && keyStatus.azure && keyStatus.claude;

  return (
    <div className="practice-view">
      {/* Back to Home header */}
      {onBack && (
        <div className="practice-header">
          <button className="practice-back-btn" onClick={onBack}>
            ← Home
          </button>
          <h2 className="practice-heading">Read Aloud</h2>
        </div>
      )}

      {/* Onboarding banner */}
      {keyStatus !== null && !keysReady && (
        <div className="practice-banner">
          <span>Add your Azure Speech key in Settings (and install the Claude CLI) to start.</span>
          <button className="btn btn--primary practice-banner-btn" onClick={onNavigateSettings}>
            Go to Settings
          </button>
        </div>
      )}

      {/* Controls row */}
      <div className="practice-controls">
        <div className="practice-selectors">
          <div className="practice-field">
            <label className="practice-label" htmlFor="language-select">
              Language
            </label>
            <select
              id="language-select"
              className="practice-select"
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

          <div className="practice-field">
            <label className="practice-label" htmlFor="level-select">
              Level
            </label>
            <select
              id="level-select"
              className="practice-select"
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
          {topicLoading ? "Generating…" : topic ? "New sentence" : "Get sentence"}
        </button>
      </div>

      {/* Sentence card */}
      {topic && (
        <TopicCard
          topic={topic}
          onHearSample={() => sampleB64 && playSample(sampleB64)}
          sampleLoading={sampleLoading}
          sampleReady={!!sampleB64}
        />
      )}

      {/* Empty state when no sentence */}
      {!topic && !topicLoading && (
        <div className="practice-empty">
          <p className="practice-empty-text">
            {keysReady
              ? "Press \"Get sentence\" to receive a sentence to read aloud."
              : "Configure your API keys in Settings first."}
          </p>
        </div>
      )}

      {/* Record button — only shown when a sentence is ready */}
      {topic && (
        <div className="practice-record-row">
          <RecordButton
            state={recordState}
            disabled={!canRecord}
            onStart={handleStartRecording}
            onStop={handleStopRecording}
          />
        </div>
      )}

      {/* Results */}
      {result && topic && (
        <div className="practice-results">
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
