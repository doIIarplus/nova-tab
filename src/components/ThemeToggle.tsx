import { Moon, Sun, Monitor } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { useThemeStore, type ThemeMode } from "@/stores/theme-store.js";

const modes: { id: ThemeMode; icon: React.ReactNode; label: string }[] = [
  { id: "dark", icon: <Moon size={14} />, label: "Dark" },
  { id: "light", icon: <Sun size={14} />, label: "Light" },
  { id: "system", icon: <Monitor size={14} />, label: "System" },
];

export function ThemeToggle() {
  const mode = useThemeStore((s) => s.mode);
  const setMode = useThemeStore((s) => s.setMode);

  const currentIndex = modes.findIndex((m) => m.id === mode);
  const next = modes[(currentIndex + 1) % modes.length]!;

  const current = modes.find((m) => m.id === mode)!;

  return (
    <button
      onClick={() => setMode(next.id)}
      className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800/60 transition-colors cursor-pointer w-full text-left"
      title={`Theme: ${mode}`}
      aria-label={`Theme: ${mode}. Click for ${next.label}`}
    >
      {current.icon}
      <span>{current.label}</span>
    </button>
  );
}
