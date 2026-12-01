import { BubbleMenu } from "@tiptap/react/menus";
import { useEditorState } from "@tiptap/react";
import type { Editor } from "@tiptap/core";
import {
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Trash2,
  Merge,
  Split,
  Rows3,
  Columns3,
} from "lucide-react";
import { cn } from "@/lib/cn.js";

interface TableToolbarProps {
  editor: Editor;
}

// Stable references so BubbleMenu doesn't re-dispatch its options each render.
const MENU_OPTIONS = { placement: "top", offset: { mainAxis: 8 } } as const;
const MENU_STYLE = { zIndex: 9999 };
const appendToBody = () => document.body;
function shouldShowTable({ editor: ed }: { editor: Editor }) {
  return ed.isActive("tableCell") || ed.isActive("tableHeader");
}

export function TableToolbar({ editor }: TableToolbarProps) {
  const can = useEditorState({
    editor,
    selector: ({ editor: ed }) => ({
      merge: ed.can().mergeCells(),
      split: ed.can().splitCell(),
    }),
  });

  return (
    <BubbleMenu
      editor={editor}
      options={MENU_OPTIONS}
      shouldShow={shouldShowTable}
      appendTo={appendToBody}
      style={MENU_STYLE}
    >
      <div
        role="toolbar"
        aria-label="Table"
        className="flex items-center gap-0.5 bg-surface-850 border border-surface-700/50 rounded-lg shadow-md shadow-black/30 p-1"
      >
        {/* Row controls */}
        <TBtn
          onClick={() => editor.chain().focus().addRowBefore().run()}
          icon={<ArrowUp size={14} />}
          title="Add row above"
        />
        <TBtn
          onClick={() => editor.chain().focus().addRowAfter().run()}
          icon={<ArrowDown size={14} />}
          title="Add row below"
        />
        <TBtn
          onClick={() => editor.chain().focus().deleteRow().run()}
          icon={<Rows3 size={14} />}
          title="Delete row"
          danger
        />

        <div className="w-px h-4 bg-surface-700 mx-0.5" aria-hidden />

        {/* Column controls */}
        <TBtn
          onClick={() => editor.chain().focus().addColumnBefore().run()}
          icon={<ArrowLeft size={14} />}
          title="Add column left"
        />
        <TBtn
          onClick={() => editor.chain().focus().addColumnAfter().run()}
          icon={<ArrowRight size={14} />}
          title="Add column right"
        />
        <TBtn
          onClick={() => editor.chain().focus().deleteColumn().run()}
          icon={<Columns3 size={14} />}
          title="Delete column"
          danger
        />

        <div className="w-px h-4 bg-surface-700 mx-0.5" aria-hidden />

        {/* Merge / Split */}
        <TBtn
          onClick={() => editor.chain().focus().mergeCells().run()}
          icon={<Merge size={14} />}
          title="Merge cells"
          disabled={!can?.merge}
        />
        <TBtn
          onClick={() => editor.chain().focus().splitCell().run()}
          icon={<Split size={14} />}
          title="Split cell"
          disabled={!can?.split}
        />

        <div className="w-px h-4 bg-surface-700 mx-0.5" aria-hidden />

        {/* Delete table */}
        <TBtn
          onClick={() => editor.chain().focus().deleteTable().run()}
          icon={<Trash2 size={14} />}
          title="Delete table"
          danger
        />
      </div>
    </BubbleMenu>
  );
}

function TBtn({
  onClick,
  icon,
  title,
  danger,
  disabled,
}: {
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      disabled={disabled}
      className={cn(
        "p-1.5 rounded-md transition-colors cursor-pointer",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
        "disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent",
        danger
          ? "text-surface-400 hover:text-danger-default hover:bg-danger-muted"
          : "text-surface-400 hover:text-surface-100 hover:bg-surface-800",
      )}
    >
      {icon}
    </button>
  );
}
