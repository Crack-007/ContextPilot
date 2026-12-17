import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { localStore } from "@/lib/platform";

export type Persona = "leader" | "delivery" | "engineer" | "explorer";
export type TextSize = "standard" | "large";

export interface UiPreferences {
  persona: Persona;
  textSize: TextSize;
  highContrast: boolean;
  reducedMotion: boolean;
}

export const DEFAULT_UI_PREFERENCES: UiPreferences = {
  persona: "explorer",
  textSize: "standard",
  highContrast: false,
  reducedMotion: false,
};

interface UiContextValue {
  prefs: UiPreferences;
  setPref: <K extends keyof UiPreferences>(key: K, value: UiPreferences[K]) => void;
  welcomeOpen: boolean;
  setWelcomeOpen: (open: boolean) => void;
  tourOpen: boolean;
  startTour: () => void;
  endTour: () => void;
}

const UiContext = createContext<UiContextValue | null>(null);

/** Display, accessibility and onboarding state. Device-local only; no workspace data. */
export function UiProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<UiPreferences>(() => ({
    ...DEFAULT_UI_PREFERENCES,
    ...localStore.read<Partial<UiPreferences>>("ui:prefs", {}),
  }));
  const [welcomeOpen, setWelcomeOpenState] = useState<boolean>(() => !localStore.read<boolean>("ui:welcomed", false));
  const [tourOpen, setTourOpen] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.textSize = prefs.textSize;
    if (prefs.highContrast) root.dataset.contrast = "high";
    else delete root.dataset.contrast;
    if (prefs.reducedMotion) root.dataset.motion = "reduced";
    else delete root.dataset.motion;
  }, [prefs.textSize, prefs.highContrast, prefs.reducedMotion]);

  const setPref = useCallback(<K extends keyof UiPreferences>(key: K, value: UiPreferences[K]) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      localStore.write("ui:prefs", next);
      return next;
    });
  }, []);

  const setWelcomeOpen = useCallback((open: boolean) => {
    setWelcomeOpenState(open);
    if (!open) localStore.write("ui:welcomed", true);
  }, []);

  const startTour = useCallback(() => {
    setWelcomeOpenState(false);
    localStore.write("ui:welcomed", true);
    setTourOpen(true);
  }, []);

  const endTour = useCallback(() => setTourOpen(false), []);

  const value: UiContextValue = {
    prefs,
    setPref,
    welcomeOpen,
    setWelcomeOpen,
    tourOpen,
    startTour,
    endTour,
  };

  return <UiContext.Provider value={value}>{children}</UiContext.Provider>;
}

export function useUi(): UiContextValue {
  const ctx = useContext(UiContext);
  if (!ctx) throw new Error("useUi must be used within UiProvider");
  return ctx;
}
