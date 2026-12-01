import { create } from "zustand";
import { persist } from "zustand/middleware";
import { persistSyncStorage } from "./persist-storage.js";

export type ThemeMode = "dark" | "light" | "system";

interface ThemeStore {
  mode: ThemeMode;
  accentColor: string;
  textScale: number; // 0.75 – 1.5, default 1
  /** App theme preset id (from APP_THEMES) — undefined means "midnight" (default) */
  themeId: string;
  /** Global font family override */
  fontFamily: string;
  /** Background image URL */
  bgImage: string;
  /** Background image opacity (0–1) */
  bgImageOpacity: number;
  /** Vault auto-lock timeout in minutes. 0 = only when Chrome quits */
  vaultTimeout: number;

  setMode: (mode: ThemeMode) => void;
  setAccentColor: (color: string) => void;
  setTextScale: (scale: number) => void;
  setThemeId: (id: string) => void;
  setFontFamily: (family: string) => void;
  setBgImage: (url: string) => void;
  setBgImageOpacity: (opacity: number) => void;
  setVaultTimeout: (minutes: number) => void;
  resolvedMode: () => "dark" | "light";
}

export const useThemeStore = create<ThemeStore>()(
  persist(
    (set, get) => ({
      mode: "dark",
      accentColor: "oklch(0.65 0.18 250)",
      textScale: 1,
      themeId: "midnight",
      fontFamily: "",
      bgImage: "",
      bgImageOpacity: 0.15,
      vaultTimeout: 480, // 8 hours default

      setMode: (mode) => set({ mode }),
      setAccentColor: (accentColor) => set({ accentColor }),
      setTextScale: (scale) => set({ textScale: Math.round(scale * 100) / 100 }),
      setThemeId: (themeId) => set({ themeId }),
      setFontFamily: (fontFamily) => set({ fontFamily }),
      setBgImage: (bgImage) => set({ bgImage }),
      setBgImageOpacity: (bgImageOpacity) => set({ bgImageOpacity }),
      setVaultTimeout: (vaultTimeout) => set({ vaultTimeout }),
      resolvedMode: () => {
        const { mode } = get();
        if (mode === "system") {
          return window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light";
        }
        return mode;
      },
    }),
    {
      name: "nova-tab-theme",
      storage: persistSyncStorage,
    },
  ),
);
