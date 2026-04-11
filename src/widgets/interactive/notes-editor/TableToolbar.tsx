import { BubbleMenu } from "@tiptap/react/menus";
import type { Editor } from "@tiptap/core";
import {
  Plus,
  Minus,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Trash2,
  Merge,
  Split,
} from "lucide-react";
import { cn } from "@/lib/cn.js";

interface TableToolbarProps {
  editor: Editor;
}

export function TableToolbar({ editor }: TableToolbarProps) {
  return (
    <BubbleMenu
      editor={editor}
      options={{
        placement: "top",
        offset: { mainAxis: 8 },
      }}
      shouldShow={({ editor: ed }) =>
        ed.isActive("tableCell") || ed.isActive("tableHeader")
      }
      appendTo={() => document.body}
      style={{ zIndex: 9999 }}
    >
      <div className="flex items-center gap-0.5 bg-surface-850 border border-surface-700/50 rounded-lg shadow-xl p-1">
        {/* Row controls */}
        <TBtn
          onClick={() => editor.chain().focus().addRowBefore().run()}
          icon={<ArrowUp size={12} />}
          title="Add row above"
        />
        <TBtn
          onClick={() => editor.chain().focus().addRowAfter().run()}
          icon={<ArrowDown size={12} />}
          title="Add row below"
        />
        <TBtn
          onClick={() => editor.chain().focus().deleteRow().run()}
          icon={<Minus size={12} />}
          title="Delete row"
          danger
        />

        <div className="w-px h-4 bg-surface-700 mx-0.5" />

        {/* Column controls */}
        <TBtn
          onClick={() => editor.chain().focus().addColumnBefore().run()}
          icon={<ArrowLeft size={12} />}
          title="Add column left"
        />
        <TBtn
          onClick={() => editor.chain().focus().addColumnAfter().run()}
          icon={<ArrowRight size={12} />}
          title="Add column right"
        />
        <TBtn
          onClick={() => editor.chain().focus().deleteColumn().run()}
          icon={<Minus size={12} />}
          title="Delete column"
          danger
        />

        <div className="w-px h-4 bg-surface-700 mx-0.5" />

        {/* Merge / Split */}
        <TBtn
          onClick={() => editor.chain().focus().mergeCells().run()}
          icon={<Merge size={12} />}
          title="Merge cells"
        />
        <TBtn
          onClick={() => editor.chain().focus().splitCell().run()}
          icon={<Split size={12} />}
          title="Split cell"
        />

        <div className="w-px h-4 bg-surface-700 mx-0.5" />

        {/* Delete table */}
        <TBtn
          onClick={() => editor.chain().focus().deleteTable().run()}
          icon={<Trash2 size={12} />}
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
}: {
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={cn(
        "p-1.5 rounded transition-colors cursor-pointer",
        danger
          ? "text-surface-400 hover:text-red-400 hover:bg-red-500/10"
          : "text-surface-400 hover:text-surface-200 hover:bg-surface-800",
      )}
    >
      {icon}
    </button>
  );
}
