import {
  useState,
  useEffect,
  useCallback,
  useRef,
  forwardRef,
  useImperativeHandle,
} from "react";
import {
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  ListChecks,
  Quote,
  Code2,
  Minus,
  Table2,
  ImagePlus,
  CalendarDays,
  CalendarClock,
} from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/cn.js";
import type { Editor, Range } from "@tiptap/core";
import { compressImage } from "./extensions/image-utils.js";

export interface SlashCommandItem {
  title: string;
  description: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  command: (props: { editor: Editor; range: Range }) => void;
}

export const SLASH_ITEMS: SlashCommandItem[] = [
  {
    title: "Heading 1",
    description: "Large heading",
    icon: Heading1,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setHeading({ level: 1 }).run(),
  },
  {
    title: "Heading 2",
    description: "Medium heading",
    icon: Heading2,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setHeading({ level: 2 }).run(),
  },
  {
    title: "Heading 3",
    description: "Small heading",
    icon: Heading3,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setHeading({ level: 3 }).run(),
  },
  {
    title: "Bullet list",
    description: "Unordered list",
    icon: List,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleBulletList().run(),
  },
  {
    title: "Numbered list",
    description: "Ordered list",
    icon: ListOrdered,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleOrderedList().run(),
  },
  {
    title: "Task list",
    description: "Checklist with checkboxes",
    icon: ListChecks,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleTaskList().run(),
  },
  {
    title: "Quote",
    description: "Blockquote",
    icon: Quote,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleBlockquote().run(),
  },
  {
    title: "Code block",
    description: "Code snippet",
    icon: Code2,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).toggleCodeBlock().run(),
  },
  {
    title: "Divider",
    description: "Horizontal rule",
    icon: Minus,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).setHorizontalRule().run(),
  },
  {
    title: "Table",
    description: "Insert a table",
    icon: Table2,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
  {
    title: "Image",
    description: "Upload an image",
    icon: ImagePlus,
    command: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).run();
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        try {
          const src = await compressImage(file, 1200);
          if (!editor.isDestroyed) editor.chain().focus().setImage({ src }).run();
        } catch {
          /* unreadable image — nothing to insert */
        }
      };
      input.click();
    },
  },
  {
    title: "Today",
    description: "Date chip that always shows today",
    icon: CalendarDays,
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).insertDateChip().run(),
  },
  {
    title: "Date",
    description: "Fixed date chip — click it to pick a day",
    icon: CalendarClock,
    // A fixed ISO date (not the live "today" chip) so the picked day sticks.
    command: ({ editor, range }) =>
      editor.chain().focus().deleteRange(range).insertDateChip(format(new Date(), "yyyy-MM-dd")).run(),
  },
];

interface SlashCommandMenuProps {
  items: SlashCommandItem[];
  command: (item: SlashCommandItem) => void;
}

export interface SlashCommandMenuRef {
  onKeyDown: (props: { event: KeyboardEvent }) => boolean;
}

export const SlashCommandMenu = forwardRef<
  SlashCommandMenuRef,
  SlashCommandMenuProps
>(function SlashCommandMenu({ items, command }, ref) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectedIndex(0);
  }, [items]);

  // Keep the keyboard-selected row visible inside the scrolling list.
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${selectedIndex}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  const selectItem = useCallback(
    (index: number) => {
      const item = items[index];
      if (item) command(item);
    },
    [items, command],
  );

  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }: { event: KeyboardEvent }) => {
      // Nothing matches: let Enter/arrows behave normally in the editor.
      if (items.length === 0) return false;
      if (event.key === "ArrowUp") {
        setSelectedIndex((i) => (i + items.length - 1) % items.length);
        return true;
      }
      if (event.key === "ArrowDown") {
        setSelectedIndex((i) => (i + 1) % items.length);
        return true;
      }
      if (event.key === "Enter") {
        selectItem(selectedIndex);
        return true;
      }
      return false;
    },
  }));

  if (items.length === 0) {
    return (
      <div className="bg-surface-850 border border-surface-700/50 rounded-lg shadow-md shadow-black/30 p-3 min-w-[200px]">
        <p className="text-sm text-surface-500">No matching commands</p>
      </div>
    );
  }

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label="Insert block"
      className="bg-surface-850 border border-surface-700/50 rounded-lg shadow-md shadow-black/30 p-1.5 min-w-[220px] max-h-[300px] overflow-auto"
    >
      {items.map((item, index) => {
        const Icon = item.icon;
        return (
          <button
            key={item.title}
            type="button"
            role="option"
            aria-selected={index === selectedIndex}
            data-index={index}
            // Keep focus in the editor so the suggestion stays active.
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => setSelectedIndex(index)}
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
              <p className="text-xs text-surface-500 truncate">
                {item.description}
              </p>
            </div>
          </button>
        );
      })}
    </div>
  );
});
