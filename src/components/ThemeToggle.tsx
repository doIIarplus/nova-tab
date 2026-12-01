import { Moon, Sun, Monitor } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { useThemeStore, type ThemeMode } from "@/stores/theme-store.js";

const modes: { id: ThemeMode; icon: React.ReactNode; label: string }[] = [
  { id: "dark", icon: <Moon size={14} />, label: "Dark" },
  { id: "light", icon: <Sun size={14} />, label: "Light" },
  { id: "system", icon: <Monitor size={14} />, label: "System" },
];

/**
 * Segmented three-way theme picker. A single cycling button hid the other two
 * states — you had to click blind to discover them. All three options are
 * always visible; the active one is highlighted.
 */
export function ThemeToggle() {
  const mode = useThemeStore((s) => s.mode);
  const setMode = useThemeStore((s) => s.setMode);

  return (
    <div className="flex items-center gap-2 px-3 py-2 w-full">
      <span className="text-sm text-surface-300">Theme</span>
      <div
        role="radiogroup"
        aria-label="Theme"
        className="ml-auto flex rounded-lg bg-surface-800/60 p-0.5"
      >
        {modes.map((m) => (
          <button
            key={m.id}
            role="radio"
            aria-checked={mode === m.id}
            title={m.label}
            aria-label={`${m.label} theme`}
            onClick={() => setMode(m.id)}
            className={cn(
              "flex items-center justify-center w-8 h-7 rounded-md transition-colors cursor-pointer",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
              mode === m.id
                ? "bg-surface-600/80 text-surface-100"
                : "text-surface-400 hover:text-surface-200",
            )}
          >
            {m.icon}
          </button>
        ))}
      </div>
    </div>
  );
}
