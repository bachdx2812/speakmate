import type { Attempt } from "../types";
import "./TrendChart.css";

interface TrendChartProps {
  attempts: Attempt[]; // chronological order (oldest first)
}

const WIDTH = 400;
const HEIGHT = 80;
const PAD_X = 12;
const PAD_Y = 8;

function scoreColor(score: number): string {
  if (score >= 80) return "var(--color-score-green)";
  if (score >= 60) return "var(--color-score-amber)";
  return "var(--color-score-red)";
}

// Hand-rolled SVG line chart — no external deps.
export function TrendChart({ attempts }: TrendChartProps) {
  if (attempts.length === 0) return null;

  const scores = attempts.map((a) => a.combined);
  const n = scores.length;

  // Map score 0-100 to y coordinate (inverted: 100 = top)
  const toY = (s: number) =>
    PAD_Y + ((100 - s) / 100) * (HEIGHT - PAD_Y * 2);

  // Map index to x coordinate
  const toX = (i: number) =>
    n === 1
      ? WIDTH / 2
      : PAD_X + (i / (n - 1)) * (WIDTH - PAD_X * 2);

  const points = scores.map((s, i) => ({ x: toX(i), y: toY(s) }));

  // Build polyline points string
  const polyline = points.map((p) => `${p.x},${p.y}`).join(" ");

  // Build area fill path (closed below)
  const areaPath =
    `M ${points[0].x},${toY(0)} ` +
    points.map((p) => `L ${p.x},${p.y}`).join(" ") +
    ` L ${points[n - 1].x},${toY(0)} Z`;

  const last = scores[n - 1];
  const lastColor = scoreColor(last);

  return (
    <div className="trend-chart">
      <div className="trend-chart-header">
        <span className="trend-chart-title">Progress trend</span>
        <span className="trend-chart-latest" style={{ color: lastColor }}>
          Latest: {Math.round(last)}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        width="100%"
        height={HEIGHT}
        aria-label="Score trend chart"
        role="img"
      >
        {/* Horizontal guide lines */}
        {[25, 50, 75].map((v) => (
          <line
            key={v}
            x1={PAD_X}
            y1={toY(v)}
            x2={WIDTH - PAD_X}
            y2={toY(v)}
            stroke="var(--color-border)"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
        ))}

        {/* Area fill */}
        <defs>
          <linearGradient id="area-gradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent)" stopOpacity={0.18} />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <path d={areaPath} fill="url(#area-gradient)" />

        {/* Line */}
        <polyline
          points={polyline}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Data points */}
        {points.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r={i === n - 1 ? 4.5 : 3}
            fill={scoreColor(scores[i])}
            stroke="var(--color-surface)"
            strokeWidth={1.5}
          />
        ))}
      </svg>
    </div>
  );
}
