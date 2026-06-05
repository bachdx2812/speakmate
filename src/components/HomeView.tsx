import { useEffect, useState } from "react";
import type { Stats, Attempt, Language } from "../types";
import { getStats, listAttempts } from "../lib/api";
import type { ToastKind } from "./Toast";
import "./HomeView.css";

type ActiveMode = "read_aloud" | "free_speech" | "shadowing" | "roleplay";

interface HomeViewProps {
  onSelectMode: (mode: ActiveMode) => void;
  onViewStats: () => void;
  onToast: (kind: ToastKind, text: string) => void;
}

const LANG_FLAG: Record<Language, string> = {
  "en-US": "🇺🇸",
  "ja-JP": "🇯🇵",
};

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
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

// Mode cards: Read Aloud, Free Speech, Shadowing are active; Roleplay is next phase
const MODE_CARDS = [
  {
    id: "read_aloud" as const,
    icon: "🎙",
    title: "Read Aloud",
    desc: "Read a generated sentence and get pronunciation feedback.",
    active: true,
  },
  {
    id: "free_speech" as const,
    icon: "💬",
    title: "Free Speech",
    desc: "Speak freely and receive grammar & fluency feedback.",
    active: true,
  },
  {
    id: "shadowing" as const,
    icon: "🔄",
    title: "Shadowing",
    desc: "Mimic native speech patterns to improve prosody.",
    active: true,
  },
  {
    id: "roleplay" as const,
    icon: "🎭",
    title: "Roleplay",
    desc: "Practice conversational scenarios with an AI partner.",
    active: true,
  },
];

export function HomeView({ onSelectMode, onViewStats, onToast }: HomeViewProps) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [recentAttempts, setRecentAttempts] = useState<Attempt[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([getStats(), listAttempts(5)])
      .then(([s, attempts]) => {
        setStats(s);
        setRecentAttempts(attempts);
      })
      .catch((err: unknown) => {
        onToast(
          "error",
          err instanceof Error ? err.message : "Failed to load dashboard"
        );
      })
      .finally(() => setLoading(false));
  }, [onToast]);

  const greeting = getGreeting();

  return (
    <div className="home-view">
      {/* Greeting */}
      <div className="home-greeting">
        <h1 className="home-greeting-text">{greeting}</h1>
        {!loading && stats && stats.streakDays > 0 && (
          <span className="home-streak-chip">
            🔥 {stats.streakDays} day streak
          </span>
        )}
      </div>

      {/* Quick stats row */}
      {!loading && stats && (
        <div className="home-stats-row">
          <div className="home-stat-item">
            <span className="home-stat-value">{stats.totalAttempts}</span>
            <span className="home-stat-label">Attempts</span>
          </div>
          <div className="home-stat-divider" />
          <div className="home-stat-item">
            <span className="home-stat-value">
              {stats.avgScore > 0 ? Math.round(stats.avgScore) : "—"}
            </span>
            <span className="home-stat-label">Avg score</span>
          </div>
          <div className="home-stat-divider" />
          <div className="home-stat-item">
            <span className="home-stat-value">{stats.practicedDays}</span>
            <span className="home-stat-label">Days practiced</span>
          </div>
        </div>
      )}

      {/* Mode cards */}
      <section className="home-section">
        <h2 className="home-section-title">Practice modes</h2>
        <div className="home-modes-grid">
          {MODE_CARDS.map((card) => (
            <button
              key={card.id}
              className={`home-mode-card${card.active ? " home-mode-card--active" : " home-mode-card--disabled"}`}
              onClick={
                card.active
                  ? () => onSelectMode(card.id as ActiveMode)
                  : undefined
              }
              disabled={!card.active}
            >
              <span className="home-mode-icon" aria-hidden="true">
                {card.icon}
              </span>
              <div className="home-mode-body">
                <span className="home-mode-title">{card.title}</span>
                <span className="home-mode-desc">{card.desc}</span>
              </div>
              {!card.active && (
                <span className="home-mode-coming-soon">Coming soon</span>
              )}
            </button>
          ))}
        </div>
      </section>

      {/* Recent attempts */}
      <section className="home-section">
        <div className="home-section-header">
          <h2 className="home-section-title">Recent sessions</h2>
          {recentAttempts.length > 0 && (
            <button className="home-view-all-btn" onClick={onViewStats}>
              View all →
            </button>
          )}
        </div>

        {loading && (
          <div className="home-loading">Loading…</div>
        )}

        {!loading && recentAttempts.length === 0 && (
          <div className="home-empty">
            <span className="home-empty-icon">🎯</span>
            <p className="home-empty-text">No sessions yet</p>
            <p className="home-empty-sub">
              Complete your first Read Aloud session to see it here.
            </p>
          </div>
        )}

        {!loading && recentAttempts.length > 0 && (
          <ul className="home-attempts-list">
            {recentAttempts.map((a) => (
              <li key={a.id}>
                <button className="home-attempt-row" onClick={onViewStats}>
                  <div className="home-attempt-left">
                    <span className="home-attempt-flag">
                      {LANG_FLAG[a.language]}
                    </span>
                    <div className="home-attempt-info">
                      <span className="home-attempt-topic">
                        {a.topic.length > 55 ? a.topic.slice(0, 55) + "…" : a.topic}
                      </span>
                      <span className="home-attempt-meta">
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
    </div>
  );
}
