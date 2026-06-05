import type { PronScores } from "../types";
import { WordColored } from "./WordColored";
import "./ChatBubble.css";

// ── Types ──────────────────────────────────────────────────────────────────

interface AiBubbleProps {
  text: string;
  audioBase64: string;
  /** Replay the stored base64 MP3. */
  onReplay: () => void;
}

interface UserBubbleProps {
  text: string;
  pron: PronScores;
}

// ── Helpers ────────────────────────────────────────────────────────────────

function scoreClass(score: number): string {
  if (score >= 80) return "chat-score-chip--green";
  if (score >= 60) return "chat-score-chip--amber";
  return "chat-score-chip--red";
}

// ── Sub-components ─────────────────────────────────────────────────────────

/** AI message bubble — left-aligned with coral accent border. */
export function AiBubble({ text, audioBase64, onReplay }: AiBubbleProps) {
  return (
    <div className="chat-bubble chat-bubble--ai">
      <div className="chat-bubble-content">
        <p className="chat-bubble-text">{text}</p>
        {audioBase64 && (
          <button
            className="chat-replay-btn"
            onClick={onReplay}
            aria-label="Replay AI audio"
            title="Replay"
          >
            {/* Speaker icon via unicode */}
            🔊
          </button>
        )}
      </div>
    </div>
  );
}

/** User message bubble — right-aligned with pronunciation chip + colored words. */
export function UserBubble({ text, pron }: UserBubbleProps) {
  const score = Math.round(pron.pronunciation);

  return (
    <div className="chat-bubble chat-bubble--user">
      <div className="chat-bubble-content">
        {/* Per-word colored transcript if available */}
        {pron.words.length > 0 ? (
          <WordColored words={pron.words} />
        ) : (
          <p className="chat-bubble-text">{text}</p>
        )}
        <span className={`chat-score-chip ${scoreClass(score)}`}>
          {score}
        </span>
      </div>
    </div>
  );
}

/** Thinking indicator — AI is generating a response. */
export function ThinkingBubble() {
  return (
    <div className="chat-bubble chat-bubble--ai chat-bubble--thinking">
      <span className="chat-thinking-dot" />
      <span className="chat-thinking-dot" />
      <span className="chat-thinking-dot" />
    </div>
  );
}
