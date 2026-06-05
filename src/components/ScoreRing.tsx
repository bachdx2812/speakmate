import "./ScoreRing.css";

interface ScoreRingProps {
  score: number; // 0-100
  size?: number;
  strokeWidth?: number;
  label?: string;
  previousScore?: number; // for delta display
}

function scoreColor(score: number): string {
  if (score >= 80) return "var(--color-score-green)";
  if (score >= 60) return "var(--color-score-amber)";
  return "var(--color-score-red)";
}

export function ScoreRing({
  score,
  size = 120,
  strokeWidth = 10,
  label,
  previousScore,
}: ScoreRingProps) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;
  const color = scoreColor(score);
  const cx = size / 2;
  const cy = size / 2;

  const delta =
    previousScore !== undefined ? Math.round(score - previousScore) : null;

  return (
    <div className="score-ring-wrapper" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {/* Track */}
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke="var(--color-border)"
          strokeWidth={strokeWidth}
        />
        {/* Progress */}
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${cx} ${cy})`}
          style={{ transition: "stroke-dashoffset 600ms ease" }}
        />
      </svg>
      <div className="score-ring-center">
        <span className="score-ring-value" style={{ color }}>
          {Math.round(score)}
        </span>
        {label && <span className="score-ring-label">{label}</span>}
        {delta !== null && (
          <span
            className={`score-ring-delta ${delta >= 0 ? "score-ring-delta--up" : "score-ring-delta--down"}`}
          >
            {delta >= 0 ? "▲" : "▼"} {Math.abs(delta)}
          </span>
        )}
      </div>
    </div>
  );
}
