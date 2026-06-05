import { useEffect, useState } from "react";
import "./styles/globals.css";
import { Nav } from "./components/Nav";
import type { NavView } from "./components/Nav";
import { HomeView } from "./components/HomeView";
import { PracticeView } from "./components/PracticeView";
import { FreeSpeechView } from "./components/FreeSpeechView";
import { ShadowingView } from "./components/ShadowingView";
import { RoleplayView } from "./components/RoleplayView";
import { StatsView } from "./components/StatsView";
import { SettingsView } from "./components/SettingsView";
import { OnboardingView } from "./components/OnboardingView";
import { Toast, useToast } from "./components/Toast";
import { useSettings } from "./hooks/use-settings";
import { useApiKeyStatus } from "./hooks/use-api-key-status";
import { requestMicrophonePermission } from "./lib/api";
import "./App.css";

// Extend NavView with practice sub-views.
// Nav highlights Home while in any of these modes.
type AppView = NavView | "free_speech" | "shadowing" | "roleplay";

export default function App() {
  const [activeView, setActiveView] = useState<AppView>("home");
  const [showOnboarding, setShowOnboarding] = useState(false);
  const { messages, push, dismiss } = useToast();

  const { settings, updateSettings } = useSettings();
  const { status: keyStatus, refetch: refetchKeys } = useApiKeyStatus();

  // Show onboarding overlay when Azure key is absent.
  // Only evaluate once keyStatus is loaded (non-null).
  useEffect(() => {
    if (keyStatus !== null && !keyStatus.azure) {
      setShowOnboarding(true);
    }
  }, [keyStatus]);

  // Ask for mic access up-front — only when keys are ready so we don't
  // prompt before the user has configured the app.
  useEffect(() => {
    if (keyStatus?.azure) {
      requestMicrophonePermission().catch(() => {});
    }
  }, [keyStatus?.azure]);

  const handleNavigateSettings = () => setActiveView("settings");
  const handleBackToHome = () => setActiveView("home");
  const handleViewStats = () => setActiveView("stats");

  // HomeView calls this with the selected mode id
  const handleSelectMode = (
    mode: "read_aloud" | "free_speech" | "shadowing" | "roleplay"
  ) => {
    if (mode === "read_aloud") setActiveView("practice");
    else setActiveView(mode);
  };

  const handleOnboardingComplete = async () => {
    setShowOnboarding(false);
    await refetchKeys();
  };

  const handleOnboardingSkip = () => {
    setShowOnboarding(false);
  };

  // Nav receives a NavView; map practice sub-views → "home" so Home stays lit
  const navActive: NavView =
    activeView === "practice" ||
    activeView === "free_speech" ||
    activeView === "shadowing" ||
    activeView === "roleplay"
      ? "home"
      : (activeView as NavView);

  return (
    <div className="app-shell">
      <Nav active={navActive} onChange={(v) => setActiveView(v)} />

      <main className="app-main">
        <div className="app-content">
          {activeView === "home" && (
            <HomeView
              onSelectMode={handleSelectMode}
              onViewStats={handleViewStats}
              onToast={push}
            />
          )}

          {activeView === "practice" && (
            <PracticeView
              keyStatus={keyStatus}
              onToast={push}
              onNavigateSettings={handleNavigateSettings}
              onBack={handleBackToHome}
            />
          )}

          {activeView === "free_speech" && (
            <FreeSpeechView
              keyStatus={keyStatus}
              onToast={push}
              onNavigateSettings={handleNavigateSettings}
              onBack={handleBackToHome}
            />
          )}

          {activeView === "shadowing" && (
            <ShadowingView
              keyStatus={keyStatus}
              onToast={push}
              onNavigateSettings={handleNavigateSettings}
              onBack={handleBackToHome}
            />
          )}

          {activeView === "roleplay" && (
            <RoleplayView
              keyStatus={keyStatus}
              onToast={push}
              onNavigateSettings={handleNavigateSettings}
              onBack={handleBackToHome}
            />
          )}

          {activeView === "stats" && (
            <StatsView onToast={push} />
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

      {/* Onboarding overlay — shown on first run until Azure key is set */}
      {showOnboarding && keyStatus !== null && (
        <OnboardingView
          settings={settings}
          credentialStatus={keyStatus}
          onComplete={handleOnboardingComplete}
          onSkip={handleOnboardingSkip}
          onToast={push}
        />
      )}

      <Toast messages={messages} onDismiss={dismiss} />
    </div>
  );
}
