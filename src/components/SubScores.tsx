import type { PronScores, Feedback } from "../types";
import "./SubScores.css";

interface SubScoresProps {
  pron: PronScores;
  feedback: Feedback | null;
}

interface ScoreBarProps {
  label: string;
  value: number | null;
}

function scoreColor(v: number): string {
  if (v >= 80) return "var(--color-score-green)";
  if (v >= 60) return "var(--color-score-amber)";
  return "var(--color-score-red)";
}

function ScoreBar({ label, value }: ScoreBarProps) {
  if (value === null) return null;

  const color = scoreColor(value);

  return (
    <div className="sub-score-item">
      <div className="sub-score-header">
        <span className="sub-score-label">{label}</span>
        <span className="sub-score-value" style={{ color }}>
          {Math.round(value)}
        </span>
      </div>
      <div className="sub-score-track">
        <div
          className="sub-score-fill"
          style={{
            width: `${value}%`,
            background: color,
            transition: "width 500ms ease",
          }}
        />
      </div>
    </div>
  );
}

export function SubScores({ pron, feedback }: SubScoresProps) {
  return (
    <div className="sub-scores">
      <ScoreBar label="Accuracy" value={pron.accuracy} />
      <ScoreBar label="Fluency" value={pron.fluency} />
      {pron.prosody !== null && (
        <ScoreBar label="Prosody" value={pron.prosody} />
      )}
      {pron.completeness !== null && (
        <ScoreBar label="Completeness" value={pron.completeness} />
      )}
      {feedback !== null && (
        <ScoreBar label="Grammar" value={feedback.grammarScore} />
      )}
    </div>
  );
}
