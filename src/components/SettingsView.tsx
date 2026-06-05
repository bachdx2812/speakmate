import { useState } from "react";
import type { CredentialStatus, Settings, Language, Level } from "../types";
import { saveCredentials } from "../lib/api";
import type { ToastKind } from "./Toast";
import "./SettingsView.css";

interface SettingsViewProps {
  keyStatus: CredentialStatus | null;
  settings: Settings;
  onSettingsChange: (partial: Partial<Settings>) => Promise<void>;
  onKeysRefresh: () => Promise<void>;
  onToast: (kind: ToastKind, text: string) => void;
}

const LANGUAGES: { value: Language; label: string }[] = [
  { value: "en-US", label: "English (US)" },
  { value: "ja-JP", label: "Japanese" },
];

const LEVELS: { value: Level; label: string }[] = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
];

export function SettingsView({
  keyStatus,
  settings,
  onSettingsChange,
  onKeysRefresh,
  onToast,
}: SettingsViewProps) {
  // API key form state — write-only, never display back
  const [azureKey, setAzureKey] = useState("");
  const [azureRegion, setAzureRegion] = useState(settings.azureRegion);
  const [claudeModel, setClaudeModel] = useState(
    settings.claudeModel.toLowerCase()
  );
  const [saving, setSaving] = useState(false);

  const handleSaveKeys = async () => {
    setSaving(true);
    try {
      // Only pass the key when non-empty so the existing stored key is kept
      await saveCredentials({
        ...(azureKey ? { azureKey } : {}),
      });
      // Persist region + Claude model via the shared settings hook (merges & saves)
      await onSettingsChange({ azureRegion, claudeModel });
      await onKeysRefresh();
      // Clear the key field — keys are write-only
      setAzureKey("");
      onToast("success", "Settings saved");
    } catch (err: unknown) {
      onToast(
        "error",
        err instanceof Error ? err.message : "Failed to save settings"
      );
    } finally {
      setSaving(false);
    }
  };

  const statusIcon = (ok: boolean | undefined) => {
    if (ok === undefined) return "–";
    return ok ? "✓" : "✗";
  };

  const statusClass = (ok: boolean | undefined) => {
    if (ok === undefined) return "";
    return ok ? "status--ok" : "status--fail";
  };

  return (
    <div className="settings-view">
      <h2 className="settings-title">Settings</h2>

      {/* API Credentials section */}
      <section className="settings-card">
        <h3 className="settings-card-title">API credentials</h3>
        <p className="settings-card-desc">
          Your Azure key is stored locally on this Mac (app data folder, not
          synced anywhere). Enter it only when you want to update it — leaving the
          field blank keeps the existing value.
        </p>

        <div className="settings-status-row">
          <span className="settings-status-item">
            <span className={`status-badge ${statusClass(keyStatus?.azure)}`}>
              {statusIcon(keyStatus?.azure)}
            </span>
            Azure Speech
          </span>
          <span className="settings-status-item">
            <span className={`status-badge ${statusClass(keyStatus?.claude)}`}>
              {statusIcon(keyStatus?.claude)}
            </span>
            Claude CLI
          </span>
        </div>

        <div className="settings-fields">
          <div className="settings-field">
            <label className="settings-label" htmlFor="azure-key">
              Azure Speech key
            </label>
            <input
              id="azure-key"
              type="password"
              className="settings-input"
              placeholder="Paste new key to update…"
              value={azureKey}
              onChange={(e) => setAzureKey(e.target.value)}
              autoComplete="off"
            />
          </div>

          <div className="settings-field">
            <label className="settings-label" htmlFor="azure-region">
              Azure region
            </label>
            <input
              id="azure-region"
              type="text"
              className="settings-input"
              placeholder="e.g. southeastasia"
              value={azureRegion}
              onChange={(e) => setAzureRegion(e.target.value)}
              autoComplete="off"
            />
          </div>

          <div className="settings-field">
            <label className="settings-label" htmlFor="claude-model">
              Claude model <span className="settings-optional">(optional)</span>
            </label>
            <select
              id="claude-model"
              className="settings-select"
              value={claudeModel}
              onChange={(e) => setClaudeModel(e.target.value)}
            >
              <option value="">Default (CLI default)</option>
              <option value="haiku">Haiku — fastest</option>
              <option value="sonnet">Sonnet — balanced</option>
              <option value="opus">Opus — most capable</option>
            </select>
            <p className="settings-hint">
              Text feedback uses your local <strong>Claude CLI</strong> — no API
              key needed. Faster model = quicker scoring.
            </p>
          </div>
        </div>
      </section>

      {/* Defaults section */}
      <section className="settings-card">
        <h3 className="settings-card-title">Defaults</h3>

        <div className="settings-fields">
          <div className="settings-field">
            <label className="settings-label" htmlFor="default-language">
              Target language
            </label>
            <select
              id="default-language"
              className="settings-select"
              value={settings.targetLanguage}
              onChange={(e) =>
                onSettingsChange({ targetLanguage: e.target.value as Language })
              }
            >
              {LANGUAGES.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div className="settings-field">
            <label className="settings-label" htmlFor="default-level">
              Default level
            </label>
            <select
              id="default-level"
              className="settings-select"
              value={settings.level}
              onChange={(e) =>
                onSettingsChange({ level: e.target.value as Level })
              }
            >
              {LEVELS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <div className="settings-actions">
        <button
          className="btn btn--primary"
          onClick={handleSaveKeys}
          disabled={saving}
        >
          {saving ? "Saving…" : "Save settings"}
        </button>
      </div>
    </div>
  );
}
