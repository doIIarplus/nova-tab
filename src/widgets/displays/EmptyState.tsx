import type { LucideIcon } from "lucide-react";
import { Database } from "lucide-react";
import { cn } from "@/lib/cn.js";

/**
 * Shared widget empty state (STYLE_GUIDE §7.10). Use whenever a data widget
 * has nothing to show: consistent icon + readable title + optional hint
 * telling the user which connector/config produces the data this widget
 * wants, plus an optional action button.
 *
 * - `hint` and `description` are aliases (`description` matches the guide).
 * - `tone="danger"` is for error states ("Couldn't load…").
 */
export function EmptyState({
  icon: Icon = Database,
  title,
  hint,
  description,
  action,
  tone = "default",
}: {
  icon?: LucideIcon;
  title: string;
  hint?: string;
  description?: string;
  action?: { label: string; onClick: () => void };
  tone?: "default" | "danger";
}) {
  const body = description ?? hint;
  return (
    <div
      className="h-full flex flex-col items-center justify-center gap-1.5 text-center px-3 py-2 overflow-hidden"
      role={tone === "danger" ? "alert" : undefined}
    >
      <Icon
        size={20}
        className={cn("shrink-0", tone === "danger" ? "text-danger-default" : "text-surface-500")}
        aria-hidden
      />
      <p
        className={cn(
          "text-sm font-medium",
          tone === "danger" ? "text-danger-default" : "text-surface-300",
        )}
      >
        {title}
      </p>
      {body && <p className="text-xs text-surface-500 max-w-[260px] line-clamp-3">{body}</p>}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="mt-1 h-7 px-2.5 rounded-lg text-xs font-medium text-surface-100 bg-surface-800 hover:bg-surface-700 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
