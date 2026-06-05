import { useState, useEffect, useCallback } from "react";
import type { Settings, Language, Level } from "../types";
import { getSettings, saveSettings } from "../lib/api";

const DEFAULT_SETTINGS: Settings = {
  targetLanguage: "en-US",
  level: "beginner",
  azureRegion: "southeastasia",
  claudeModel: "",
};

interface UseSettingsReturn {
  settings: Settings;
  loading: boolean;
  error: string | null;
  updateLanguage: (lang: Language) => Promise<void>;
  updateLevel: (level: Level) => Promise<void>;
  updateSettings: (partial: Partial<Settings>) => Promise<void>;
}

export function useSettings(): UseSettingsReturn {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getSettings()
      .then((s) => {
        setSettings(s);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Failed to load settings");
      })
      .finally(() => setLoading(false));
  }, []);

  const updateSettings = useCallback(
    async (partial: Partial<Settings>) => {
      const next = { ...settings, ...partial };
      setSettings(next);
      try {
        await saveSettings(next);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Failed to save settings");
      }
    },
    [settings]
  );

  const updateLanguage = useCallback(
    (lang: Language) => updateSettings({ targetLanguage: lang }),
    [updateSettings]
  );

  const updateLevel = useCallback(
    (level: Level) => updateSettings({ level }),
    [updateSettings]
  );

  return { settings, loading, error, updateLanguage, updateLevel, updateSettings };
}
