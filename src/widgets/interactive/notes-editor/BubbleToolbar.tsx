import { useCallback, useState } from "react";
import { BubbleMenu } from "@tiptap/react/menus";
import type { Editor } from "@tiptap/core";
import {
  Bold,
  Italic,
  Strikethrough,
  Code,
  Link2,
  Unlink,
  Palette,
  Highlighter,
  Type,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import { ColorPicker, FontSizePicker } from "./ColorPicker.js";

interface BubbleToolbarProps {
  editor: Editor;
}

export function BubbleToolbar({ editor }: BubbleToolbarProps) {
  const [linkInput, setLinkInput] = useState("");
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [showColorPicker, setShowColorPicker] = useState<"text" | "highlight" | null>(null);
  const [showFontSize, setShowFontSize] = useState(false);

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

  // Don't show when inside a table (TableToolbar handles that)
  const shouldShow = useCallback(
    ({ editor: ed }: { editor: Editor }) => {
      if (ed.isActive("tableCell") || ed.isActive("tableHeader")) return false;
      return ed.state.selection.content().size > 0;
    },
    [],
  );

  return (
    <BubbleMenu
      editor={editor}
      options={{
        placement: "top",
        offset: { mainAxis: 8 },
      }}
      shouldShow={shouldShow}
      appendTo={() => document.body}
      style={{ zIndex: 9999 }}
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
            {/* Text formatting */}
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

            <Divider />

            {/* Link */}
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

            <Divider />

            {/* Text color */}
            <div className="relative">
              <ToolbarButton
                active={!!editor.getAttributes("textStyle").color}
                onClick={() => {
                  setShowColorPicker(showColorPicker === "text" ? null : "text");
                  setShowFontSize(false);
                }}
                icon={<Palette size={14} />}
                title="Text color"
                indicatorColor={editor.getAttributes("textStyle").color}
              />
              {showColorPicker === "text" && (
                <ColorPicker
                  mode="text"
                  activeColor={editor.getAttributes("textStyle").color ?? null}
                  onSelect={(color) => {
                    if (color) {
                      editor.chain().focus().setColor(color).run();
                    } else {
                      editor.chain().focus().unsetColor().run();
                    }
                  }}
                  onClose={() => setShowColorPicker(null)}
                />
              )}
            </div>

            {/* Highlight */}
            <div className="relative">
              <ToolbarButton
                active={editor.isActive("highlight")}
                onClick={() => {
                  setShowColorPicker(showColorPicker === "highlight" ? null : "highlight");
                  setShowFontSize(false);
                }}
                icon={<Highlighter size={14} />}
                title="Highlight"
                indicatorColor={editor.getAttributes("highlight").color}
              />
              {showColorPicker === "highlight" && (
                <ColorPicker
                  mode="highlight"
                  activeColor={editor.getAttributes("highlight").color ?? null}
                  onSelect={(color) => {
                    if (color) {
                      editor.chain().focus().toggleHighlight({ color }).run();
                    } else {
                      editor.chain().focus().unsetHighlight().run();
                    }
                  }}
                  onClose={() => setShowColorPicker(null)}
                />
              )}
            </div>

            {/* Font size */}
            <div className="relative">
              <ToolbarButton
                active={!!editor.getAttributes("textStyle").fontSize}
                onClick={() => {
                  setShowFontSize(!showFontSize);
                  setShowColorPicker(null);
                }}
                icon={<Type size={14} />}
                title="Font size"
              />
              {showFontSize && (
                <FontSizePicker
                  activeSize={editor.getAttributes("textStyle").fontSize ?? null}
                  onSelect={(size) => {
                    if (size) {
                      editor.chain().focus().setFontSize(size).run();
                    } else {
                      editor.chain().focus().unsetFontSize().run();
                    }
                  }}
                  onClose={() => setShowFontSize(false)}
                />
              )}
            </div>

            <Divider />

            {/* Alignment */}
            <ToolbarButton
              active={editor.isActive({ textAlign: "left" })}
              onClick={() => editor.chain().focus().setTextAlign("left").run()}
              icon={<AlignLeft size={14} />}
              title="Align left"
            />
            <ToolbarButton
              active={editor.isActive({ textAlign: "center" })}
              onClick={() => editor.chain().focus().setTextAlign("center").run()}
              icon={<AlignCenter size={14} />}
              title="Align center"
            />
            <ToolbarButton
              active={editor.isActive({ textAlign: "right" })}
              onClick={() => editor.chain().focus().setTextAlign("right").run()}
              icon={<AlignRight size={14} />}
              title="Align right"
            />
            <ToolbarButton
              active={editor.isActive({ textAlign: "justify" })}
              onClick={() => editor.chain().focus().setTextAlign("justify").run()}
              icon={<AlignJustify size={14} />}
              title="Justify"
            />
          </>
        )}
      </div>
    </BubbleMenu>
  );
}

function Divider() {
  return <div className="w-px h-4 bg-surface-700 mx-0.5" />;
}

function ToolbarButton({
  active,
  onClick,
  icon,
  title,
  indicatorColor,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  indicatorColor?: string;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={cn(
        "p-1.5 rounded transition-colors cursor-pointer relative",
        active
          ? "bg-accent-500/20 text-accent-400"
          : "text-surface-400 hover:text-surface-200 hover:bg-surface-800",
      )}
    >
      {icon}
      {indicatorColor && (
        <span
          className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-2.5 h-0.5 rounded-full"
          style={{ backgroundColor: indicatorColor }}
        />
      )}
    </button>
  );
}
