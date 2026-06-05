import { useEffect, useState } from "react";
import "./styles/globals.css";
import { Nav } from "./components/Nav";
import type { NavView } from "./components/Nav";
import { PracticeView } from "./components/PracticeView";
import { HistoryView } from "./components/HistoryView";
import { SettingsView } from "./components/SettingsView";
import { Toast, useToast } from "./components/Toast";
import { useSettings } from "./hooks/use-settings";
import { useApiKeyStatus } from "./hooks/use-api-key-status";
import { requestMicrophonePermission } from "./lib/api";
import "./App.css";

export default function App() {
  const [activeView, setActiveView] = useState<NavView>("practice");
  const { messages, push, dismiss } = useToast();

  const { settings, updateSettings } = useSettings();
  const { status: keyStatus, refetch: refetchKeys } = useApiKeyStatus();

  const handleNavigateSettings = () => setActiveView("settings");

  // Ask for microphone access up-front so the OS prompt appears once at launch,
  // not on the first recording.
  useEffect(() => {
    requestMicrophonePermission().catch(() => {});
  }, []);

  return (
    <div className="app-shell">
      <Nav active={activeView} onChange={setActiveView} />

      <main className="app-main">
        <div className="app-content">
          {activeView === "practice" && (
            <PracticeView
              keyStatus={keyStatus}
              onToast={push}
              onNavigateSettings={handleNavigateSettings}
            />
          )}

          {activeView === "history" && (
            <HistoryView onToast={push} />
          )}

          {activeView === "settings" && (
            <SettingsView
              keyStatus={keyStatus}
              settings={settings}
              onSettingsChange={updateSettings}
              onKeysRefresh={refetchKeys}
              onToast={push}
            />
          )}
        </div>
      </main>

      <Toast messages={messages} onDismiss={dismiss} />
    </div>
  );
}
