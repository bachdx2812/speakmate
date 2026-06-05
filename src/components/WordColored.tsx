import type { WordScore } from "../types";
import "./WordColored.css";

interface WordColoredProps {
  words: WordScore[];
}

function wordColor(accuracy: number, errorType: string): string {
  if (errorType === "Omission") return "var(--color-score-red)";
  if (errorType === "Insertion") return "var(--color-score-amber)";
  if (accuracy >= 80) return "var(--color-score-green)";
  if (accuracy >= 60) return "var(--color-score-amber)";
  return "var(--color-score-red)";
}

// Renders transcript words colored by per-word pronunciation accuracy.
export function WordColored({ words }: WordColoredProps) {
  if (words.length === 0) return null;

  return (
    <p className="word-colored">
      {words.map((w, i) => (
        <span
          key={i}
          className="word-colored-token"
          style={{ color: wordColor(w.accuracy, w.errorType) }}
          title={`${w.errorType !== "None" ? w.errorType + " — " : ""}${Math.round(w.accuracy)}/100`}
        >
          {w.word}
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </p>
  );
}
