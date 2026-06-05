import { useState, useEffect } from "react";
import type { Stats, Attempt, DailyStat, Language } from "../types";
import { getStats, listAttempts, getAttempt } from "../lib/api";
import { TrendChart } from "./TrendChart";
import { ResultsPanel } from "./ResultsPanel";
import type { ToastKind } from "./Toast";
import "./StatsView.css";

interface StatsViewProps {
  onToast: (kind: ToastKind, text: string) => void;
}

const LANG_FLAG: Record<Language, string> = {
  "en-US": "🇺🇸",
  "ja-JP": "🇯🇵",
};

const LANG_LABEL: Record<Language, string> = {
  "en-US": "English (US)",
  "ja-JP": "Japanese",
};

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function scoreClass(score: number): string {
  if (score >= 80) return "badge--green";
  if (score >= 60) return "badge--amber";
  return "badge--red";
}

// ── Activity heatmap helpers ──────────────────────────────────────────────

/** Returns the last N weeks of dates as YYYY-MM-DD, Sunday-first. */
function buildCalendarGrid(weeks = 12): string[][] {
  const today = new Date();
  // Move to Sunday of current week
  const dayOfWeek = today.getDay(); // 0=Sun
  const sunday = new Date(today);
  sunday.setDate(today.getDate() - dayOfWeek);

  const grid: string[][] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const week: string[] = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(sunday);
      date.setDate(sunday.getDate() - w * 7 + d);
      // Don't include future days
      if (date <= today) {
        week.push(date.toISOString().slice(0, 10));
      } else {
        week.push("");
      }
    }
    grid.push(week);
  }
  return grid;
}

function heatmapOpacity(count: number, maxCount: number): number {
  if (count === 0 || maxCount === 0) return 0;
  // Minimum 0.2 so even a single attempt is visible
  return 0.2 + (count / maxCount) * 0.8;
}

// ── Stat card ─────────────────────────────────────────────────────────────

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="stats-card">
      <span className="stats-card-value">{value}</span>
      <span className="stats-card-label">{label}</span>
    </div>
  );
}

// ── Activity heatmap ──────────────────────────────────────────────────────

interface HeatmapProps {
  daily: DailyStat[];
}

function ActivityHeatmap({ daily }: HeatmapProps) {
  const [tooltip, setTooltip] = useState<{
    date: string;
    count: number;
    avgScore: number;
    x: number;
    y: number;
  } | null>(null);

  const dailyMap = new Map<string, DailyStat>();
  for (const d of daily) {
    dailyMap.set(d.date, d);
  }

  const grid = buildCalendarGrid(12);
  const maxCount = Math.max(...daily.map((d) => d.count), 1);

  const DAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"];
  const CELL = 14;
  const GAP = 2;
  const LABEL_W = 14;

  const totalW = LABEL_W + grid.length * (CELL + GAP) - GAP;
  const totalH = 7 * (CELL + GAP) - GAP;

  return (
    <div className="heatmap-wrap">
      <div className="heatmap-scroll" style={{ position: "relative" }}>
        <svg
          width={totalW}
          height={totalH + 20}
          aria-label="Activity heatmap"
          role="img"
          style={{ display: "block", overflow: "visible" }}
        >
          {/* Day-of-week labels */}
          {DAY_LABELS.map((lbl, di) => (
            <text
              key={di}
              x={0}
              y={di * (CELL + GAP) + CELL * 0.8}
              fontSize={9}
              fill="var(--color-text-tertiary)"
              fontFamily="var(--font-body)"
            >
              {di % 2 === 0 ? lbl : ""}
            </text>
          ))}

          {/* Cells */}
          {grid.map((week, wi) =>
            week.map((dateStr, di) => {
              if (!dateStr) return null;
              const stat = dailyMap.get(dateStr);
              const count = stat?.count ?? 0;
              const opacity = heatmapOpacity(count, maxCount);
              const cx = LABEL_W + wi * (CELL + GAP);
              const cy = di * (CELL + GAP);

              return (
                <rect
                  key={`${wi}-${di}`}
                  x={cx}
                  y={cy}
                  width={CELL}
                  height={CELL}
                  rx={3}
                  ry={3}
                  fill={count > 0 ? "var(--color-accent)" : "var(--color-border)"}
                  fillOpacity={count > 0 ? opacity : 1}
                  style={{ cursor: count > 0 ? "pointer" : "default" }}
                  onMouseEnter={(e) => {
                    const rect = (
                      e.currentTarget.closest("svg") as SVGSVGElement
                    ).getBoundingClientRect();
                    setTooltip({
                      date: dateStr,
                      count,
                      avgScore: stat?.avgScore ?? 0,
                      x: cx + CELL / 2,
                      y: cy,
                    });
                    void rect; // suppress unused warning
                  }}
                  onMouseLeave={() => setTooltip(null)}
                />
              );
            })
          )}

          {/* Tooltip */}
          {tooltip && tooltip.count > 0 && (
            <g>
              <rect
                x={tooltip.x - 52}
                y={tooltip.y - 38}
                width={104}
                height={32}
                rx={6}
                fill="var(--color-text-primary)"
                opacity={0.92}
              />
              <text
                x={tooltip.x}
                y={tooltip.y - 22}
                textAnchor="middle"
                fontSize={9}
                fill="var(--color-text-on-accent)"
                fontFamily="var(--font-body)"
              >
                {tooltip.date}
              </text>
              <text
                x={tooltip.x}
                y={tooltip.y - 11}
                textAnchor="middle"
                fontSize={9}
                fill="var(--color-text-on-accent)"
                fontFamily="var(--font-body)"
              >
                {tooltip.count} session{tooltip.count !== 1 ? "s" : ""} · avg{" "}
                {Math.round(tooltip.avgScore)}
              </text>
            </g>
          )}
        </svg>
      </div>
      <div className="heatmap-legend">
        <span className="heatmap-legend-label">Less</span>
        {[0, 0.25, 0.5, 0.75, 1].map((opacity, i) => (
          <span
            key={i}
            className="heatmap-legend-cell"
            style={{
              background:
                opacity === 0
                  ? "var(--color-border)"
                  : "var(--color-accent)",
              opacity: opacity === 0 ? 1 : 0.2 + opacity * 0.8,
            }}
          />
        ))}
        <span className="heatmap-legend-label">More</span>
      </div>
    </div>
  );
}

// ── Per-language breakdown ────────────────────────────────────────────────

interface LanguageBreakdownProps {
  byLanguage: Stats["byLanguage"];
}

function LanguageBreakdown({ byLanguage }: LanguageBreakdownProps) {
  if (byLanguage.length === 0) return null;

  const maxAttempts = Math.max(...byLanguage.map((l) => l.attempts), 1);

  return (
    <div className="stats-lang-list">
      {byLanguage.map((lang) => (
        <div key={lang.language} className="stats-lang-row">
          <span className="stats-lang-flag">{LANG_FLAG[lang.language]}</span>
          <div className="stats-lang-info">
            <div className="stats-lang-header">
              <span className="stats-lang-name">{LANG_LABEL[lang.language]}</span>
              <span className="stats-lang-meta">
                {lang.attempts} attempt{lang.attempts !== 1 ? "s" : ""} ·{" "}
                avg {Math.round(lang.avgScore)}
              </span>
            </div>
            <div className="stats-lang-bar-track">
              <div
                className="stats-lang-bar-fill"
                style={{ width: `${(lang.attempts / maxAttempts) * 100}%` }}
              />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Main StatsView ────────────────────────────────────────────────────────

export function StatsView({ onToast }: StatsViewProps) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [loading, setLoading] = useState(true);

  // Detail view state
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detailAttempt, setDetailAttempt] = useState<Attempt | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    Promise.all([getStats(), listAttempts(50)])
      .then(([s, list]) => {
        setStats(s);
        setAttempts(list);
      })
      .catch((err: unknown) => {
        onToast(
          "error",
          err instanceof Error ? err.message : "Failed to load stats"
        );
      })
      .finally(() => setLoading(false));
  }, [onToast]);

  const handleSelectAttempt = async (id: number) => {
    // Use cached list data when possible
    const cached = attempts.find((a) => a.id === id);
    if (cached) {
      setSelectedId(id);
      setDetailAttempt(cached);
      return;
    }
    setSelectedId(id);
    setDetailLoading(true);
    try {
      const detail = await getAttempt(id);
      setDetailAttempt(detail);
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Failed to load attempt"
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const handleBack = () => {
    setSelectedId(null);
    setDetailAttempt(null);
  };

  // ── Detail panel ────────────────────────────────────────────────────────
  if (selectedId !== null) {
    return (
      <div className="stats-view">
        <button className="btn btn--secondary stats-back-btn" onClick={handleBack}>
          ← Back
        </button>
        {detailLoading && <div className="stats-loading">Loading…</div>}
        {detailAttempt && (
          <>
            <div className="stats-detail-meta">
              <span className="stats-detail-date">
                {formatDate(detailAttempt.createdAt)}
              </span>
              <span className="stats-detail-lang">
                {LANG_FLAG[detailAttempt.language]} {detailAttempt.language}
              </span>
              <span className="stats-detail-level">{detailAttempt.level}</span>
            </div>
            <p className="stats-detail-topic">{detailAttempt.topic}</p>
            <ResultsPanel
              result={{
                transcript: detailAttempt.transcript,
                pron: detailAttempt.pron,
                feedback: detailAttempt.feedback,
                combined: detailAttempt.combined,
              }}
              referenceText={detailAttempt.topic}
              readOnly
            />
          </>
        )}
      </div>
    );
  }

  // ── Main stats panel ─────────────────────────────────────────────────────
  return (
    <div className="stats-view">
      <h2 className="stats-title">Stats</h2>

      {loading && <div className="stats-loading">Loading…</div>}

      {!loading && stats && (
        <>
          {/* Top stat cards */}
          <div className="stats-cards-grid">
            <StatCard
              label="Streak"
              value={stats.streakDays > 0 ? `${stats.streakDays} days` : "—"}
            />
            <StatCard label="Total sessions" value={stats.totalAttempts} />
            <StatCard label="Days practiced" value={stats.practicedDays} />
            <StatCard
              label="Avg score"
              value={stats.avgScore > 0 ? Math.round(stats.avgScore) : "—"}
            />
            <StatCard
              label="Best score"
              value={stats.bestScore > 0 ? Math.round(stats.bestScore) : "—"}
            />
          </div>

          {/* Activity calendar */}
          {stats.daily.length > 0 && (
            <section className="stats-section">
              <h3 className="stats-section-title">Activity</h3>
              <div className="stats-panel">
                <ActivityHeatmap daily={stats.daily} />
              </div>
            </section>
          )}

          {/* Per-language breakdown */}
          {stats.byLanguage.length > 0 && (
            <section className="stats-section">
              <h3 className="stats-section-title">By language</h3>
              <div className="stats-panel">
                <LanguageBreakdown byLanguage={stats.byLanguage} />
              </div>
            </section>
          )}

          {/* Score trend */}
          {attempts.length > 0 && (
            <section className="stats-section">
              <h3 className="stats-section-title">Score trend</h3>
              <div className="stats-panel">
                <TrendChart attempts={[...attempts].reverse()} />
              </div>
            </section>
          )}

          {/* History list */}
          <section className="stats-section">
            <h3 className="stats-section-title">All sessions</h3>

            {attempts.length === 0 && (
              <div className="stats-empty">
                <p className="stats-empty-text">No sessions yet.</p>
                <p className="stats-empty-sub">
                  Complete a Read Aloud session to see your history here.
                </p>
              </div>
            )}

            {attempts.length > 0 && (
              <ul className="stats-history-list">
                {attempts.map((a) => (
                  <li key={a.id}>
                    <button
                      className="stats-history-row"
                      onClick={() => handleSelectAttempt(a.id)}
                    >
                      <div className="stats-history-left">
                        <span className="stats-history-flag">
                          {LANG_FLAG[a.language]}
                        </span>
                        <div className="stats-history-info">
                          <span className="stats-history-topic">
                            {a.topic.length > 60
                              ? a.topic.slice(0, 60) + "…"
                              : a.topic}
                          </span>
                          <span className="stats-history-meta">
                            {formatDate(a.createdAt)} · {a.level}
                          </span>
                        </div>
                      </div>
                      <span className={`badge ${scoreClass(a.combined)}`}>
                        {Math.round(a.combined)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {/* Empty state — no data at all */}
      {!loading && !stats && (
        <div className="stats-empty">
          <p className="stats-empty-text">No data yet.</p>
          <p className="stats-empty-sub">
            Start practicing to see your stats here.
          </p>
        </div>
      )}
    </div>
  );
}
