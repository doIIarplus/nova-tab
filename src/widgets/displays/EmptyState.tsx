import type { LucideIcon } from "lucide-react";
import { Database } from "lucide-react";

/**
 * Shared widget empty state. Use whenever a data widget has no rows to show:
 * consistent icon + readable title + optional hint telling the user which
 * connector/config produces the data this widget wants.
 */
export function EmptyState({
  icon: Icon = Database,
  title,
  hint,
}: {
  icon?: LucideIcon;
  title: string;
  hint?: string;
}) {
  return (
    <div className="h-full flex flex-col items-center justify-center gap-1.5 text-center px-3">
      <Icon size={20} className="text-surface-600" aria-hidden />
      <p className="text-sm text-surface-400">{title}</p>
      {hint && <p className="text-xs text-surface-500 max-w-[260px]">{hint}</p>}
    </div>
  );
}
