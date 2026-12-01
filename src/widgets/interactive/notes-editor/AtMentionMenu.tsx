import {
  useState,
  useEffect,
  useCallback,
  forwardRef,
  useImperativeHandle,
} from "react";
import { CalendarDays } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { format } from "date-fns";

export interface AtMentionItem {
  id: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

/** Returns @-mention items filtered by query. Date description is always fresh. */
export function getAtMentionItems(query: string): AtMentionItem[] {
  const items: AtMentionItem[] = [
    {
      id: "today",
      title: "Today",
      description: format(new Date(), "EEE, MMM d, yyyy"),
      icon: CalendarDays,
    },
  ];
  if (!query) return items;
  return items.filter((item) =>
    item.title.toLowerCase().startsWith(query.toLowerCase()),
  );
}

interface AtMentionMenuProps {
  items: AtMentionItem[];
  command: (item: AtMentionItem) => void;
  /** Text typed after "@". */
  query?: string;
}

export interface AtMentionMenuRef {
  onKeyDown: (props: { event: KeyboardEvent }) => boolean;
}

export const AtMentionMenu = forwardRef<AtMentionMenuRef, AtMentionMenuProps>(
  function AtMentionMenu({ items, command, query = "" }, ref) {
    const [selectedIndex, setSelectedIndex] = useState(0);

    useEffect(() => {
      setSelectedIndex(0);
    }, [items]);

    const selectItem = useCallback(
      (index: number) => {
        const item = items[index];
        if (item) command(item);
      },
      [items, command],
    );

    useImperativeHandle(ref, () => ({
      onKeyDown: ({ event }: { event: KeyboardEvent }) => {
        if (items.length === 0) return false;
        if (event.key === "ArrowUp") {
          setSelectedIndex((i) => (i + items.length - 1) % items.length);
          return true;
        }
        if (event.key === "ArrowDown") {
          setSelectedIndex((i) => (i + 1) % items.length);
          return true;
        }
        // Space completes only a fully typed keyword ("@today "), so "meet @ noon"
        // or "@t" followed by a space stays plain text.
        const exact = items[selectedIndex]?.title.toLowerCase() === query.toLowerCase();
        if (event.key === "Enter" || (event.key === " " && exact)) {
          selectItem(selectedIndex);
          return true;
        }
        return false;
      },
    }));

    if (items.length === 0) return null;

    return (
      <div
        role="listbox"
        aria-label="Insert"
        className="bg-surface-850 border border-surface-700/50 rounded-lg shadow-md shadow-black/30 p-1.5 min-w-[220px]"
      >
        {items.map((item, index) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={index === selectedIndex}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => selectItem(index)}
              className={cn(
                "flex items-center gap-2.5 w-full px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer",
                index === selectedIndex
                  ? "bg-surface-800 text-surface-100"
                  : "text-surface-400 hover:bg-surface-800/50 hover:text-surface-200",
              )}
            >
              <div
                className={cn(
                  "w-7 h-7 rounded-md flex items-center justify-center shrink-0",
                  index === selectedIndex
                    ? "bg-surface-700/50 text-surface-200"
                    : "bg-surface-800/50 text-surface-500",
                )}
              >
                <Icon size={14} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{item.title}</p>
                <p className="text-xs text-surface-500 truncate tabular-nums">
                  {item.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    );
  },
);
