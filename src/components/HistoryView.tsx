import { useState, useEffect } from "react";
import type { Attempt, Language } from "../types";
import { listAttempts, getAttempt } from "../lib/api";
import { TrendChart } from "./TrendChart";
import { ResultsPanel } from "./ResultsPanel";
import type { ToastKind } from "./Toast";
import "./HistoryView.css";

interface HistoryViewProps {
  onToast: (kind: ToastKind, text: string) => void;
}

const LANG_FLAG: Record<Language, string> = {
  "en-US": "🇺🇸",
  "ja-JP": "🇯🇵",
};

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function scoreClass(combined: number): string {
  if (combined >= 80) return "badge--green";
  if (combined >= 60) return "badge--amber";
  return "badge--red";
}

export function HistoryView({ onToast }: HistoryViewProps) {
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detailAttempt, setDetailAttempt] = useState<Attempt | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    listAttempts(50)
      .then((list) => {
        // API returns newest-first; keep that order for the list,
        // but reverse for the chart (oldest first)
        setAttempts(list);
      })
      .catch((err: unknown) => {
        onToast(
          "error",
          err instanceof Error ? err.message : "Failed to load history"
        );
      })
      .finally(() => setLoading(false));
  }, [onToast]);

  const handleSelect = async (id: number) => {
    // Optimistically use cached data from list if available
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

  // Detail view
  if (selectedId !== null) {
    return (
      <div className="history-view">
        <button className="btn btn--secondary history-back-btn" onClick={handleBack}>
          ← Back
        </button>
        {detailLoading && <div className="history-loading">Loading…</div>}
        {detailAttempt && (
          <>
            <div className="history-detail-meta">
              <span className="history-detail-date">
                {formatDate(detailAttempt.createdAt)}
              </span>
              <span className="history-detail-lang">
                {LANG_FLAG[detailAttempt.language]} {detailAttempt.language}
              </span>
              <span className="history-detail-level">{detailAttempt.level}</span>
            </div>
            <p className="history-detail-topic">{detailAttempt.topic}</p>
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

  // List view
  return (
    <div className="history-view">
      <h2 className="history-title">History</h2>

      {loading && <div className="history-loading">Loading…</div>}

      {!loading && attempts.length === 0 && (
        <div className="history-empty">
          <p className="history-empty-text">No attempts yet.</p>
          <p className="history-empty-sub">
            Complete a practice session to see your history here.
          </p>
        </div>
      )}

      {!loading && attempts.length > 0 && (
        <>
          {/* Chart — oldest first */}
          <TrendChart attempts={[...attempts].reverse()} />

          {/* List */}
          <ul className="history-list">
            {attempts.map((a) => (
              <li key={a.id}>
                <button
                  className="history-row"
                  onClick={() => handleSelect(a.id)}
                >
                  <div className="history-row-left">
                    <span className="history-row-lang">
                      {LANG_FLAG[a.language]}
                    </span>
                    <div className="history-row-info">
                      <span className="history-row-topic">
                        {a.topic.length > 60
                          ? a.topic.slice(0, 60) + "…"
                          : a.topic}
                      </span>
                      <span className="history-row-date">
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
        </>
      )}
    </div>
  );
}
