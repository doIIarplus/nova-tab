import { useCallback, useState } from "react";
import { BubbleMenu } from "@tiptap/react/menus";
import type { Editor } from "@tiptap/core";
import { Bold, Italic, Strikethrough, Code, Link2, Unlink } from "lucide-react";
import { cn } from "@/lib/cn.js";

interface BubbleToolbarProps {
  editor: Editor;
}

export function BubbleToolbar({ editor }: BubbleToolbarProps) {
  const [linkInput, setLinkInput] = useState("");
  const [showLinkInput, setShowLinkInput] = useState(false);

  const handleLinkSubmit = useCallback(() => {
    if (linkInput.trim()) {
      const url = linkInput.match(/^https?:\/\//)
        ? linkInput.trim()
        : `https://${linkInput.trim()}`;
      editor.chain().focus().setLink({ href: url }).run();
    }
    setShowLinkInput(false);
    setLinkInput("");
  }, [editor, linkInput]);

  const handleLinkToggle = useCallback(() => {
    if (editor.isActive("link")) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    setShowLinkInput(true);
    setLinkInput("");
  }, [editor]);

  return (
    <BubbleMenu
      editor={editor}
      options={{
        placement: "top",
        offset: { mainAxis: 8 },
      }}
    >
      <div className="flex items-center gap-0.5 bg-surface-850 border border-surface-700/50 rounded-lg shadow-xl p-1">
        {showLinkInput ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleLinkSubmit();
            }}
            className="flex items-center gap-1 px-1"
          >
            <input
              type="text"
              value={linkInput}
              onChange={(e) => setLinkInput(e.target.value)}
              placeholder="Paste link..."
              autoFocus
              className="bg-surface-800 border border-surface-700 rounded px-2 py-1 text-xs text-surface-200 placeholder:text-surface-600 w-44 focus:outline-none focus:border-accent-500/50"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setShowLinkInput(false);
                  setLinkInput("");
                  editor.commands.focus();
                }
              }}
            />
            <button
              type="submit"
              className="p-1 text-accent-400 hover:text-accent-300 transition-colors cursor-pointer text-xs font-medium"
            >
              Add
            </button>
          </form>
        ) : (
          <>
            <ToolbarButton
              active={editor.isActive("bold")}
              onClick={() => editor.chain().focus().toggleBold().run()}
              icon={<Bold size={14} />}
              title="Bold (Ctrl+B)"
            />
            <ToolbarButton
              active={editor.isActive("italic")}
              onClick={() => editor.chain().focus().toggleItalic().run()}
              icon={<Italic size={14} />}
              title="Italic (Ctrl+I)"
            />
            <ToolbarButton
              active={editor.isActive("strike")}
              onClick={() => editor.chain().focus().toggleStrike().run()}
              icon={<Strikethrough size={14} />}
              title="Strikethrough"
            />
            <ToolbarButton
              active={editor.isActive("code")}
              onClick={() => editor.chain().focus().toggleCode().run()}
              icon={<Code size={14} />}
              title="Inline code"
            />
            <div className="w-px h-4 bg-surface-700 mx-0.5" />
            {editor.isActive("link") ? (
              <ToolbarButton
                active
                onClick={() => editor.chain().focus().unsetLink().run()}
                icon={<Unlink size={14} />}
                title="Remove link"
              />
            ) : (
              <ToolbarButton
                active={false}
                onClick={handleLinkToggle}
                icon={<Link2 size={14} />}
                title="Add link"
              />
            )}
          </>
        )}
      </div>
    </BubbleMenu>
  );
}

function ToolbarButton({
  active,
  onClick,
  icon,
  title,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={cn(
        "p-1.5 rounded transition-colors cursor-pointer",
        active
          ? "bg-accent-500/20 text-accent-400"
          : "text-surface-400 hover:text-surface-200 hover:bg-surface-800",
      )}
    >
      {icon}
    </button>
  );
}
