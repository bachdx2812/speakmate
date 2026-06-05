import { useState } from "react";
import type { Settings, CredentialStatus, Language, Level } from "../types";
import {
  saveCredentials,
  saveSettings,
  requestMicrophonePermission,
} from "../lib/api";
import type { ToastKind } from "./Toast";
import "./OnboardingView.css";

interface OnboardingViewProps {
  settings: Settings;
  credentialStatus: CredentialStatus;
  onComplete: () => void;
  onSkip: () => void;
  onToast: (kind: ToastKind, text: string) => void;
}

type Step = 0 | 1 | 2 | 3 | 4;

const TOTAL_STEPS = 5;

const LANGUAGES: { value: Language; label: string; flag: string }[] = [
  { value: "en-US", label: "English (US)", flag: "🇺🇸" },
  { value: "ja-JP", label: "Japanese", flag: "🇯🇵" },
];

const LEVELS: { value: Level; label: string; desc: string }[] = [
  { value: "beginner", label: "Beginner", desc: "Simple, short sentences" },
  { value: "intermediate", label: "Intermediate", desc: "Natural, everyday speech" },
  { value: "advanced", label: "Advanced", desc: "Complex structures & vocabulary" },
];

export function OnboardingView({
  settings,
  credentialStatus,
  onComplete,
  onSkip,
  onToast,
}: OnboardingViewProps) {
  const [step, setStep] = useState<Step>(0);

  // Step 1 — Azure credentials
  const [azureKey, setAzureKey] = useState("");
  const [azureRegion, setAzureRegion] = useState(
    settings.azureRegion || "southeastasia"
  );
  const [savingKeys, setSavingKeys] = useState(false);

  // Step 2 — Microphone
  const [micGranted, setMicGranted] = useState(false);
  const [micLoading, setMicLoading] = useState(false);

  // Step 3 — Language + level
  const [language, setLanguage] = useState<Language>(settings.targetLanguage);
  const [level, setLevel] = useState<Level>(settings.level);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const next = () => setStep((s) => Math.min(s + 1, 4) as Step);
  const prev = () => setStep((s) => Math.max(s - 1, 0) as Step);

  // Step 1: save Azure key + region
  const handleSaveKeys = async () => {
    if (!azureKey.trim()) {
      onToast("error", "Please enter your Azure Speech key.");
      return;
    }
    setSavingKeys(true);
    try {
      await saveCredentials({ azureKey: azureKey.trim() });
      await saveSettings({ ...settings, azureRegion: azureRegion.trim() || "southeastasia" });
      onToast("success", "Azure key saved.");
      next();
    } catch (err: unknown) {
      onToast("error", err instanceof Error ? err.message : "Failed to save credentials.");
    } finally {
      setSavingKeys(false);
    }
  };

  // Step 2: request microphone
  const handleRequestMic = async () => {
    setMicLoading(true);
    try {
      await requestMicrophonePermission();
      setMicGranted(true);
    } catch {
      // Permission denied or already determined — non-fatal
      onToast("info", "Microphone access could not be confirmed. You can grant it later in System Preferences.");
    } finally {
      setMicLoading(false);
    }
  };

  // Step 3: save language + level preferences
  const handleSavePrefs = async () => {
    setSavingPrefs(true);
    try {
      await saveSettings({ ...settings, targetLanguage: language, level });
      next();
    } catch (err: unknown) {
      onToast("error", err instanceof Error ? err.message : "Failed to save preferences.");
    } finally {
      setSavingPrefs(false);
    }
  };

  return (
    <div className="onboarding-overlay">
      <div className="onboarding-modal">
        {/* Progress stepper */}
        <div className="onboarding-stepper">
          {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
            <div
              key={i}
              className={`onboarding-step-dot${
                i === step
                  ? " onboarding-step-dot--active"
                  : i < step
                  ? " onboarding-step-dot--done"
                  : ""
              }`}
            />
          ))}
        </div>

        {/* ── Step 0: Welcome ── */}
        {step === 0 && (
          <div className="onboarding-body">
            <span className="onboarding-icon">🗣</span>
            <h1 className="onboarding-heading">Welcome to SpeakMate</h1>
            <p className="onboarding-desc">
              SpeakMate helps you improve spoken language skills through AI-powered
              pronunciation feedback. Each session generates a sentence for you to
              read aloud, then scores your accuracy, fluency, and completeness.
            </p>
            <ul className="onboarding-features">
              <li>🎙 Pronunciation scoring via Azure Speech</li>
              <li>✍️ Grammar feedback via Claude AI</li>
              <li>📈 Progress tracking over time</li>
            </ul>
            <div className="onboarding-actions">
              <button className="btn btn--primary onboarding-btn" onClick={next}>
                Get started
              </button>
              <button className="onboarding-skip-btn" onClick={onSkip}>
                Skip setup
              </button>
            </div>
          </div>
        )}

        {/* ── Step 1: Azure key ── */}
        {step === 1 && (
          <div className="onboarding-body">
            <span className="onboarding-icon">🔑</span>
            <h1 className="onboarding-heading">Azure Speech key</h1>
            <p className="onboarding-desc">
              SpeakMate uses Azure Cognitive Services for pronunciation scoring.
              Your key is stored locally on this Mac and never sent anywhere else.
            </p>

            <div className="onboarding-fields">
              <div className="onboarding-field">
                <label className="onboarding-label" htmlFor="ob-azure-key">
                  Azure Speech key
                </label>
                <input
                  id="ob-azure-key"
                  type="password"
                  className="onboarding-input"
                  placeholder="Paste your key here…"
                  value={azureKey}
                  onChange={(e) => setAzureKey(e.target.value)}
                  autoComplete="off"
                />
              </div>
              <div className="onboarding-field">
                <label className="onboarding-label" htmlFor="ob-azure-region">
                  Region
                </label>
                <input
                  id="ob-azure-region"
                  type="text"
                  className="onboarding-input"
                  placeholder="e.g. southeastasia"
                  value={azureRegion}
                  onChange={(e) => setAzureRegion(e.target.value)}
                  autoComplete="off"
                />
              </div>
            </div>

            {/* Claude CLI status */}
            <div className="onboarding-claude-status">
              <span
                className={`onboarding-status-dot${
                  credentialStatus.claude
                    ? " onboarding-status-dot--ok"
                    : " onboarding-status-dot--fail"
                }`}
              />
              <span className="onboarding-status-text">
                {credentialStatus.claude
                  ? "Claude CLI detected — grammar feedback ready."
                  : "Claude CLI not found. Install it with: npm install -g @anthropic-ai/claude-cli"}
              </span>
            </div>

            <div className="onboarding-actions">
              <button className="btn btn--secondary" onClick={prev}>
                Back
              </button>
              <button
                className="btn btn--primary onboarding-btn"
                onClick={handleSaveKeys}
                disabled={savingKeys || !azureKey.trim()}
              >
                {savingKeys ? "Saving…" : "Save & continue"}
              </button>
            </div>
          </div>
        )}

        {/* ── Step 2: Microphone ── */}
        {step === 2 && (
          <div className="onboarding-body">
            <span className="onboarding-icon">🎤</span>
            <h1 className="onboarding-heading">Microphone access</h1>
            <p className="onboarding-desc">
              SpeakMate needs microphone access to record your speech. macOS will
              show a permission dialog — click Allow to continue.
            </p>

            {micGranted ? (
              <div className="onboarding-mic-granted">
                <span className="onboarding-mic-check">✓</span>
                Microphone access granted
              </div>
            ) : (
              <button
                className="btn btn--primary onboarding-btn"
                onClick={handleRequestMic}
                disabled={micLoading}
              >
                {micLoading ? "Requesting…" : "Grant microphone access"}
              </button>
            )}

            <div className="onboarding-actions">
              <button className="btn btn--secondary" onClick={prev}>
                Back
              </button>
              <button
                className="btn btn--primary onboarding-btn"
                onClick={next}
              >
                {micGranted ? "Continue" : "Skip for now"}
              </button>
            </div>
          </div>
        )}

        {/* ── Step 3: Language + level ── */}
        {step === 3 && (
          <div className="onboarding-body">
            <span className="onboarding-icon">🌐</span>
            <h1 className="onboarding-heading">Your preferences</h1>
            <p className="onboarding-desc">
              Choose the language you want to practice and your current level.
              You can change these anytime in Settings.
            </p>

            <div className="onboarding-fields">
              <div className="onboarding-field">
                <label className="onboarding-label">Language</label>
                <div className="onboarding-lang-grid">
                  {LANGUAGES.map((l) => (
                    <button
                      key={l.value}
                      className={`onboarding-choice-btn${
                        language === l.value ? " onboarding-choice-btn--selected" : ""
                      }`}
                      onClick={() => setLanguage(l.value)}
                    >
                      <span className="onboarding-choice-flag">{l.flag}</span>
                      <span>{l.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="onboarding-field">
                <label className="onboarding-label">Level</label>
                <div className="onboarding-level-list">
                  {LEVELS.map((lv) => (
                    <button
                      key={lv.value}
                      className={`onboarding-level-btn${
                        level === lv.value ? " onboarding-level-btn--selected" : ""
                      }`}
                      onClick={() => setLevel(lv.value)}
                    >
                      <span className="onboarding-level-name">{lv.label}</span>
                      <span className="onboarding-level-desc">{lv.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="onboarding-actions">
              <button className="btn btn--secondary" onClick={prev}>
                Back
              </button>
              <button
                className="btn btn--primary onboarding-btn"
                onClick={handleSavePrefs}
                disabled={savingPrefs}
              >
                {savingPrefs ? "Saving…" : "Save & continue"}
              </button>
            </div>
          </div>
        )}

        {/* ── Step 4: All done ── */}
        {step === 4 && (
          <div className="onboarding-body">
            <span className="onboarding-icon">🎉</span>
            <h1 className="onboarding-heading">You're all set!</h1>
            <p className="onboarding-desc">
              SpeakMate is ready. Head to the Home screen and tap
              "Read Aloud" to start your first session.
            </p>
            <div className="onboarding-actions">
              <button
                className="btn btn--primary onboarding-btn"
                onClick={onComplete}
              >
                Start practicing
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
