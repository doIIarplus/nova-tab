import { useCallback, useState } from "react";
import { BubbleMenu } from "@tiptap/react/menus";
import { useEditorState } from "@tiptap/react";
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

// Stable references: BubbleMenu re-dispatches its options whenever these
// props change identity, so they must not be recreated on every render.
const MENU_OPTIONS = { placement: "top", offset: { mainAxis: 8 } } as const;
const MENU_STYLE = { zIndex: 9999 };
const appendToBody = () => document.body;

// Don't show when inside a table (TableToolbar handles that)
function shouldShowBubble({ editor: ed }: { editor: Editor }) {
  if (ed.isActive("tableCell") || ed.isActive("tableHeader")) return false;
  return ed.state.selection.content().size > 0;
}

export function BubbleToolbar({ editor }: BubbleToolbarProps) {
  const [linkInput, setLinkInput] = useState("");
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [showColorPicker, setShowColorPicker] = useState<"text" | "highlight" | null>(null);
  const [showFontSize, setShowFontSize] = useState(false);

  // Re-render on selection/format changes. Without this the active states only
  // refreshed when the parent happened to re-render, so selecting plain text
  // after bold text still showed Bold as on.
  const fmt = useEditorState({
    editor,
    selector: ({ editor: ed }) => {
      const textStyle = ed.getAttributes("textStyle");
      return {
        bold: ed.isActive("bold"),
        italic: ed.isActive("italic"),
        strike: ed.isActive("strike"),
        code: ed.isActive("code"),
        link: ed.isActive("link"),
        highlight: ed.isActive("highlight"),
        textColor: (textStyle.color as string | undefined) ?? null,
        fontSize: (textStyle.fontSize as string | undefined) ?? null,
        highlightColor: (ed.getAttributes("highlight").color as string | undefined) ?? null,
        alignLeft: ed.isActive({ textAlign: "left" }),
        alignCenter: ed.isActive({ textAlign: "center" }),
        alignRight: ed.isActive({ textAlign: "right" }),
        alignJustify: ed.isActive({ textAlign: "justify" }),
      };
    },
  });

  const closeLinkInput = useCallback(() => {
    setShowLinkInput(false);
    setLinkInput("");
  }, []);

  const handleLinkSubmit = useCallback(() => {
    const raw = linkInput.trim();
    if (raw) {
      const url = /^(https?:\/\/|mailto:)/i.test(raw) ? raw : `https://${raw}`;
      editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
    }
    closeLinkInput();
  }, [editor, linkInput, closeLinkInput]);

  const handleHide = useCallback(() => {
    // Reset transient UI so the next selection opens a clean toolbar.
    setShowLinkInput(false);
    setLinkInput("");
    setShowColorPicker(null);
    setShowFontSize(false);
  }, []);

  const options = useMenuOptions(handleHide);

  return (
    <BubbleMenu
      editor={editor}
      options={options}
      shouldShow={shouldShowBubble}
      appendTo={appendToBody}
      style={MENU_STYLE}
    >
      <div
        role="toolbar"
        aria-label="Text formatting"
        className="flex items-center gap-0.5 bg-surface-850 border border-surface-700/50 rounded-lg shadow-md shadow-black/30 p-1"
      >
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
              placeholder="Paste or type a link"
              aria-label="Link URL"
              autoFocus
              className="bg-surface-800 border border-surface-700 rounded-md px-2 py-1 text-sm text-surface-200 placeholder:text-surface-500 w-48 focus:outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  closeLinkInput();
                  editor.commands.focus();
                }
              }}
            />
            <button
              type="submit"
              disabled={!linkInput.trim()}
              className="h-7 px-2 rounded-md text-accent-400 hover:bg-surface-800 transition-colors cursor-pointer text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
            >
              Add
            </button>
          </form>
        ) : (
          <>
            {/* Text formatting */}
            <ToolbarButton
              active={!!fmt?.bold}
              onClick={() => editor.chain().focus().toggleBold().run()}
              icon={<Bold size={14} />}
              title="Bold (Ctrl+B)"
            />
            <ToolbarButton
              active={!!fmt?.italic}
              onClick={() => editor.chain().focus().toggleItalic().run()}
              icon={<Italic size={14} />}
              title="Italic (Ctrl+I)"
            />
            <ToolbarButton
              active={!!fmt?.strike}
              onClick={() => editor.chain().focus().toggleStrike().run()}
              icon={<Strikethrough size={14} />}
              title="Strikethrough"
            />
            <ToolbarButton
              active={!!fmt?.code}
              onClick={() => editor.chain().focus().toggleCode().run()}
              icon={<Code size={14} />}
              title="Inline code"
            />

            <Divider />

            {/* Link */}
            {fmt?.link ? (
              <ToolbarButton
                active
                onClick={() => editor.chain().focus().extendMarkRange("link").unsetLink().run()}
                icon={<Unlink size={14} />}
                title="Remove link"
              />
            ) : (
              <ToolbarButton
                active={false}
                onClick={() => {
                  setShowLinkInput(true);
                  setLinkInput("");
                  setShowColorPicker(null);
                  setShowFontSize(false);
                }}
                icon={<Link2 size={14} />}
                title="Add link"
              />
            )}

            <Divider />

            {/* Text color */}
            <div className="relative">
              <ToolbarButton
                active={!!fmt?.textColor}
                expanded={showColorPicker === "text"}
                onClick={() => {
                  setShowColorPicker(showColorPicker === "text" ? null : "text");
                  setShowFontSize(false);
                }}
                icon={<Palette size={14} />}
                title="Text color"
                indicatorColor={fmt?.textColor ?? undefined}
              />
              {showColorPicker === "text" && (
                <ColorPicker
                  mode="text"
                  activeColor={fmt?.textColor ?? null}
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
                active={!!fmt?.highlight}
                expanded={showColorPicker === "highlight"}
                onClick={() => {
                  setShowColorPicker(showColorPicker === "highlight" ? null : "highlight");
                  setShowFontSize(false);
                }}
                icon={<Highlighter size={14} />}
                title="Highlight"
                indicatorColor={fmt?.highlightColor ?? undefined}
              />
              {showColorPicker === "highlight" && (
                <ColorPicker
                  mode="highlight"
                  activeColor={fmt?.highlightColor ?? null}
                  onSelect={(color) => {
                    if (color) {
                      editor.chain().focus().setHighlight({ color }).run();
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
                active={!!fmt?.fontSize}
                expanded={showFontSize}
                onClick={() => {
                  setShowFontSize(!showFontSize);
                  setShowColorPicker(null);
                }}
                icon={<Type size={14} />}
                title="Font size"
              />
              {showFontSize && (
                <FontSizePicker
                  activeSize={fmt?.fontSize ?? null}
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
              active={!!fmt?.alignLeft}
              onClick={() => editor.chain().focus().setTextAlign("left").run()}
              icon={<AlignLeft size={14} />}
              title="Align left"
            />
            <ToolbarButton
              active={!!fmt?.alignCenter}
              onClick={() => editor.chain().focus().setTextAlign("center").run()}
              icon={<AlignCenter size={14} />}
              title="Align center"
            />
            <ToolbarButton
              active={!!fmt?.alignRight}
              onClick={() => editor.chain().focus().setTextAlign("right").run()}
              icon={<AlignRight size={14} />}
              title="Align right"
            />
            <ToolbarButton
              active={!!fmt?.alignJustify}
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

/** Menu options with a stable identity that only changes if `onHide` does. */
function useMenuOptions(onHide: () => void) {
  const [options] = useState(() => ({ ...MENU_OPTIONS, onHide }));
  return options;
}

function Divider() {
  return <div className="w-px h-4 bg-surface-700 mx-0.5" aria-hidden />;
}

function ToolbarButton({
  active,
  expanded,
  onClick,
  icon,
  title,
  indicatorColor,
}: {
  active: boolean;
  expanded?: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  indicatorColor?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={expanded === undefined ? active : undefined}
      aria-expanded={expanded}
      className={cn(
        "p-1.5 rounded-md transition-colors cursor-pointer relative",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
        active
          ? "bg-accent-500/20 text-accent-400"
          : "text-surface-400 hover:text-surface-100 hover:bg-surface-800",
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
