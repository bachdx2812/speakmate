import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import "./RecordButton.css";

export type RecordState = "idle" | "recording" | "processing";

interface RecordButtonProps {
  state: RecordState;
  disabled?: boolean;
  onStart: () => void;
  onStop: () => void;
  maxDurationMs?: number; // default 28000
}

const MAX_DURATION_MS = 28_000;

function formatTime(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0
    ? `${m}:${s.toString().padStart(2, "0")}`
    : `0:${s.toString().padStart(2, "0")}`;
}

export function RecordButton({
  state,
  disabled = false,
  onStart,
  onStop,
  maxDurationMs = MAX_DURATION_MS,
}: RecordButtonProps) {
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0); // live mic input level (0..~1)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Start/stop the timer alongside recording state
  useEffect(() => {
    if (state === "recording") {
      setElapsed(0);
      intervalRef.current = setInterval(() => {
        setElapsed((e) => e + 100);
      }, 100);
      // Auto-stop
      autoStopRef.current = setTimeout(() => {
        onStop();
      }, maxDurationMs);
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      if (autoStopRef.current) {
        clearTimeout(autoStopRef.current);
        autoStopRef.current = null;
      }
      setElapsed(0);
    }

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (autoStopRef.current) clearTimeout(autoStopRef.current);
    };
  }, [state, maxDurationMs, onStop]);

  // Subscribe to the Rust-emitted live mic level while recording.
  useEffect(() => {
    if (state !== "recording") {
      setLevel(0);
      return;
    }
    let active = true;
    let unlisten: (() => void) | undefined;
    listen<number>("recording-level", (e) => setLevel(e.payload)).then((fn) => {
      if (active) unlisten = fn;
      else fn();
    });
    return () => {
      active = false;
      if (unlisten) unlisten();
      setLevel(0);
    };
  }, [state]);

  const handleClick = () => {
    if (state === "idle") onStart();
    else if (state === "recording") onStop();
  };

  const remaining = maxDurationMs - elapsed;
  const progressPct = (elapsed / maxDurationMs) * 100;

  return (
    <div className="record-area">
      <div className="record-button-wrap">
        {/* Circular progress ring around button when recording */}
        {state === "recording" && (
          <svg
            className="record-progress-ring"
            viewBox="0 0 80 80"
            width={80}
            height={80}
          >
            <circle
              cx={40}
              cy={40}
              r={36}
              fill="none"
              stroke="var(--color-border)"
              strokeWidth={3}
            />
            <circle
              cx={40}
              cy={40}
              r={36}
              fill="none"
              stroke="var(--color-record-active)"
              strokeWidth={3}
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 36}
              strokeDashoffset={2 * Math.PI * 36 * (1 - progressPct / 100)}
              transform="rotate(-90 40 40)"
            />
          </svg>
        )}

        <button
          className={`record-btn record-btn--${state}`}
          onClick={handleClick}
          disabled={disabled || state === "processing"}
          aria-label={
            state === "idle"
              ? "Start recording"
              : state === "recording"
                ? "Stop recording"
                : "Processing…"
          }
        >
          {state === "idle" && <span className="record-btn-icon">●</span>}
          {state === "recording" && (
            <span className="record-btn-icon record-btn-icon--stop">■</span>
          )}
          {state === "processing" && (
            <span className="record-btn-spinner" aria-hidden="true" />
          )}
        </button>
      </div>

      <div className="record-status">
        {state === "idle" && (
          <span className="record-status-text">Press to record</span>
        )}
        {state === "recording" && (
          <>
            <span className="record-status-text record-status-text--live">
              ● {formatTime(elapsed)}
            </span>
            <span className="record-status-remaining">
              {formatTime(remaining)} left
            </span>
            {/* Live mic-input meter so the user sees their voice is captured */}
            <div
              className="record-meter"
              title="Microphone input level"
              style={{
                width: 200,
                height: 8,
                marginTop: 10,
                borderRadius: 4,
                background: "var(--color-border)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: `${Math.min(100, Math.round(level * 180))}%`,
                  background:
                    level > 0.5 ? "var(--color-record-active)" : "#34c759",
                  borderRadius: 4,
                  transition: "width 80ms linear",
                }}
              />
            </div>
            <span className="record-status-remaining">
              {level < 0.01 ? "No sound — speak up" : "Listening…"}
            </span>
          </>
        )}
        {state === "processing" && (
          <span className="record-status-text">Scoring…</span>
        )}
      </div>
    </div>
  );
}
