import { useEffect, useRef, useState } from "react";
import type { ScoreResult } from "../types";
import { ScoreRing } from "./ScoreRing";
import { SubScores } from "./SubScores";
import { DiffText } from "./DiffText";
import { WordColored } from "./WordColored";
import "./ResultsPanel.css";

interface ResultsPanelProps {
  result: ScoreResult;
  referenceText: string;
  previousCombined?: number;
  recordingWavBase64?: string;
  onReRecord?: () => void;
  onSave?: () => void;
  saved?: boolean;
  saving?: boolean;
  // When true, hide action buttons (e.g. in history detail view)
  readOnly?: boolean;
}

export function ResultsPanel({
  result,
  referenceText,
  previousCombined,
  recordingWavBase64,
  onReRecord,
  onSave,
  saved,
  saving,
  readOnly = false,
}: ResultsPanelProps) {
  const { transcript, pron, feedback, combined } = result;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  // Rebuild the audio element whenever the recording changes, so a re-record
  // plays the NEW clip instead of the first one.
  useEffect(() => {
    setIsPlaying(false);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (recordingWavBase64) {
      const audio = new Audio(`data:audio/wav;base64,${recordingWavBase64}`);
      audio.addEventListener("ended", () => setIsPlaying(false));
      audioRef.current = audio;
    }
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [recordingWavBase64]);

  function handlePlayPause() {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.currentTime = 0; // always replay from the start
      audio.play().catch(() => setIsPlaying(false));
      setIsPlaying(true);
    }
  }

  return (
    <div className="results-panel">
      {/* Header: combined score ring (= pronunciation score) */}
      <div className="results-header">
        <ScoreRing
          score={combined}
          size={120}
          strokeWidth={10}
          label="Pronunciation"
          previousScore={previousCombined}
        />
        <div className="results-sub-scores">
          <SubScores pron={pron} feedback={feedback} />
        </div>
      </div>

      {/* Reference sentence colored by per-word pronunciation accuracy */}
      <section className="results-section">
        <h3 className="results-section-title">Your pronunciation</h3>
        {pron.words.length > 0 ? (
          <WordColored words={pron.words} />
        ) : (
          <p className="results-transcript">{referenceText}</p>
        )}
      </section>

      {/* What was recognized */}
      <section className="results-section">
        <h3 className="results-section-title">We heard</h3>
        <p className="results-transcript results-transcript--secondary">
          {transcript}
        </p>
        {/* Audio playback — only when recording is available */}
        {recordingWavBase64 && (
          <button
            className="btn btn--secondary results-play-btn"
            onClick={handlePlayPause}
          >
            {isPlaying ? "⏸ Pause" : "▶ Play my recording"}
          </button>
        )}
      </section>

      {/* Grammar sections — only rendered when feedback is non-null */}
      {feedback && feedback.correctedText && feedback.correctedText !== transcript && (
        <section className="results-section">
          <h3 className="results-section-title">Corrected sentence</h3>
          <DiffText original={transcript} corrected={feedback.correctedText} />
        </section>
      )}

      {feedback && feedback.overallComment && (
        <section className="results-section">
          <h3 className="results-section-title">Overall feedback</h3>
          <p className="results-comment">{feedback.overallComment}</p>
        </section>
      )}

      {feedback && feedback.errors.length > 0 && (
        <section className="results-section">
          <h3 className="results-section-title">
            Grammar errors ({feedback.errors.length})
          </h3>
          <ul className="results-errors">
            {feedback.errors.map((err, i) => (
              <li key={i} className="results-error-item">
                <div className="results-error-original">"{err.original}"</div>
                <div className="results-error-arrow">→</div>
                <div className="results-error-correction">"{err.correction}"</div>
                {err.explanation && (
                  <div className="results-error-explanation">
                    {err.explanation}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {feedback && feedback.tips.length > 0 && (
        <section className="results-section">
          <h3 className="results-section-title">Tips</h3>
          <ul className="results-tips">
            {feedback.tips.map((tip, i) => (
              <li key={i} className="results-tip-item">
                {tip}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Actions */}
      {!readOnly && (
        <div className="results-actions">
          {onReRecord && (
            <button className="btn btn--secondary" onClick={onReRecord}>
              Re-record
            </button>
          )}
          {onSave && !saved && (
            <button
              className="btn btn--primary"
              onClick={onSave}
              disabled={saving}
            >
              {saving ? "Saving…" : "Save to history"}
            </button>
          )}
          {saved && (
            <span className="results-saved-note">✓ Saved to history</span>
          )}
        </div>
      )}
    </div>
  );
}
