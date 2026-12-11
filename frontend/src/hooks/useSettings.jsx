// useSettings.js — localStorage only, never resets on login
import { createContext, useContext, useState, useCallback, useMemo } from "react";

const Ctx         = createContext(null);
const STORAGE_KEY = "ep_settings_v3";   // bumped key so old broken data is ignored

const DEFAULTS = {
  defaultMarks:   5,        // 1–10
  voiceEnabled:   true,     // show 🔊 button on AI answers
  autoPlay:       false,    // auto-play voice after each answer
  showTimestamps: true,
  fontSize:       "medium", // "small" | "medium" | "large"
  temperature:    0.1,      // LLM temperature sent to Ollama
  maxTokens:      700,      // max tokens per answer
};

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
  } catch { return { ...DEFAULTS }; }
}

function persist(s) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch {}
}

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(load);

  const update = useCallback((key, value) => {
    setSettings(prev => {
      const next = { ...prev, [key]: value };
      persist(next);
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    persist(DEFAULTS);
    setSettings({ ...DEFAULTS });
  }, []);

  const value = useMemo(() => ({ settings, update, reset }), [settings, update, reset]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useSettings = () => useContext(Ctx);
