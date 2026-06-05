import { diffWords } from "../lib/word-diff";
import "./DiffText.css";

interface DiffTextProps {
  original: string;
  corrected: string;
}

// Renders the corrected sentence with word-level diff highlighting against
// the original transcript. Added/changed words are highlighted in green,
// removed words shown with strikethrough in red.
export function DiffText({ original, corrected }: DiffTextProps) {
  const tokens = diffWords(original, corrected);

  return (
    <p className="diff-text">
      {tokens.map((token, i) => {
        if (token.op === "equal") {
          return (
            <span key={i} className="diff-equal">
              {token.word}{" "}
            </span>
          );
        }
        if (token.op === "added") {
          return (
            <span key={i} className="diff-added">
              {token.word}{" "}
            </span>
          );
        }
        // removed
        return (
          <span key={i} className="diff-removed">
            {token.word}{" "}
          </span>
        );
      })}
    </p>
  );
}
