import { useMemo, useCallback } from "react";
import { useEditor, EditorContent, ReactRenderer } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import { TextStyle } from "@tiptap/extension-text-style";
import Color from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import { Table } from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableHeader from "@tiptap/extension-table-header";
import TableCell from "@tiptap/extension-table-cell";
import Image from "@tiptap/extension-image";
import { computePosition, flip, shift, offset } from "@floating-ui/dom";
import type { Editor, Range } from "@tiptap/core";
import type { SuggestionOptions, SuggestionProps, SuggestionKeyDownProps } from "@tiptap/suggestion";

import { SlashCommand } from "./slash-command.js";
import {
  SlashCommandMenu,
  SLASH_ITEMS,
  type SlashCommandItem,
  type SlashCommandMenuRef,
} from "./SlashCommandMenu.js";
import { AtMention } from "./at-mention.js";
import {
  AtMentionMenu,
  getAtMentionItems,
  type AtMentionItem,
  type AtMentionMenuRef,
} from "./AtMentionMenu.js";
import { BubbleToolbar } from "./BubbleToolbar.js";
import { TableToolbar } from "./TableToolbar.js";
import { type NotesTheme, themeToCSS } from "./themes.js";
import { FontSize } from "./extensions/font-size.js";
import { DateChip } from "./extensions/date-chip.js";
import { SmartChip } from "./extensions/smart-chip.js";
import { isUrl, fetchUrlMetadata } from "./extensions/url-metadata.js";
import { compressImage } from "./extensions/image-utils.js";

interface RichNotesEditorProps {
  initialContent: string;
  onUpdate: (html: string) => void;
  placeholder?: string;
  theme: NotesTheme;
}

function createSuggestionRenderer(): SuggestionOptions<SlashCommandItem, SlashCommandItem>["render"] {
  return () => {
    let component: ReactRenderer<SlashCommandMenuRef> | null = null;
    let popup: HTMLDivElement | null = null;

    return {
      onStart(props: SuggestionProps<SlashCommandItem>) {
        popup = document.createElement("div");
        popup.style.position = "fixed";
        popup.style.zIndex = "9999";
        document.body.appendChild(popup);

        component = new ReactRenderer(SlashCommandMenu, {
          props: {
            items: props.items,
            command: props.command,
          },
          editor: props.editor,
        });

        popup.appendChild(component.element);
        updatePosition(props, popup);
      },

      onUpdate(props: SuggestionProps<SlashCommandItem>) {
        component?.updateProps({
          items: props.items,
          command: props.command,
        });
        if (popup) updatePosition(props, popup);
      },

      onKeyDown(props: SuggestionKeyDownProps) {
        if (props.event.key === "Escape") {
          popup?.remove();
          popup = null;
          component?.destroy();
          component = null;
          return true;
        }
        return component?.ref?.onKeyDown(props) ?? false;
      },

      onExit() {
        popup?.remove();
        popup = null;
        component?.destroy();
        component = null;
      },
    };
  };
}

function updatePosition(
  props: { clientRect?: (() => DOMRect | null) | null },
  popup: HTMLDivElement,
) {
  const clientRect = props.clientRect?.();
  if (!clientRect) return;

  const virtualEl = {
    getBoundingClientRect: () => clientRect,
  };

  computePosition(virtualEl, popup, {
    placement: "bottom-start",
    middleware: [offset(8), flip(), shift({ padding: 8 })],
  }).then(({ x, y }) => {
    popup.style.left = `${x}px`;
    popup.style.top = `${y}px`;
  });
}

// Stable suggestion renderer — created once per module, not per render
const suggestionRenderer = createSuggestionRenderer();

function filterSlashItems({ query }: { query: string }) {
  return SLASH_ITEMS.filter((item) =>
    item.title.toLowerCase().includes(query.toLowerCase()),
  );
}

function executeSlashCommand({ editor: ed, range, props: item }: { editor: Editor; range: Range; props: SlashCommandItem }) {
  item.command({ editor: ed, range });
}

// --- @mention suggestion (for @today) ---
function createAtMentionRenderer(): SuggestionOptions<AtMentionItem, AtMentionItem>["render"] {
  return () => {
    let component: ReactRenderer<AtMentionMenuRef> | null = null;
    let popup: HTMLDivElement | null = null;

    return {
      onStart(props: SuggestionProps<AtMentionItem>) {
        if (!props.items.length) return;
        popup = document.createElement("div");
        popup.style.position = "fixed";
        popup.style.zIndex = "9999";
        document.body.appendChild(popup);

        component = new ReactRenderer(AtMentionMenu, {
          props: { items: props.items, command: props.command },
          editor: props.editor,
        });
        popup.appendChild(component.element);
        updatePosition(props, popup);
      },

      onUpdate(props: SuggestionProps<AtMentionItem>) {
        if (!props.items.length) {
          popup?.remove();
          popup = null;
          component?.destroy();
          component = null;
          return;
        }
        if (!popup) {
          popup = document.createElement("div");
          popup.style.position = "fixed";
          popup.style.zIndex = "9999";
          document.body.appendChild(popup);
          component = new ReactRenderer(AtMentionMenu, {
            props: { items: props.items, command: props.command },
            editor: props.editor,
          });
          popup.appendChild(component.element);
        } else {
          component?.updateProps({ items: props.items, command: props.command });
        }
        updatePosition(props, popup);
      },

      onKeyDown(props: SuggestionKeyDownProps) {
        if (props.event.key === "Escape") {
          popup?.remove();
          popup = null;
          component?.destroy();
          component = null;
          return true;
        }
        return component?.ref?.onKeyDown(props) ?? false;
      },

      onExit() {
        popup?.remove();
        popup = null;
        component?.destroy();
        component = null;
      },
    };
  };
}

const atMentionRenderer = createAtMentionRenderer();

function filterAtItems({ query }: { query: string }) {
  return getAtMentionItems(query);
}

function executeAtCommand({ editor: ed, range, props: item }: { editor: Editor; range: Range; props: AtMentionItem }) {
  if (item.id === "today") {
    ed.chain().focus().deleteRange(range).insertDateChip().run();
  }
}

export function RichNotesEditor({
  initialContent,
  onUpdate,
  placeholder = "Type '/' for commands, '@today' for date...",
  theme,
}: RichNotesEditorProps) {
  // Memoize extensions so useEditor doesn't call setOptions() on every render
  const extensions = useMemo(
    () => [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Link.configure({
        openOnClick: true,
        autolink: true,
        HTMLAttributes: { class: "editor-link" },
      }),
      Placeholder.configure({ placeholder }),
      SlashCommand.configure({
        suggestion: {
          items: filterSlashItems,
          command: executeSlashCommand,
          render: suggestionRenderer,
        },
      }),
      // Phase 1: Text formatting
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({
        types: ["heading", "paragraph"],
        alignments: ["left", "center", "right", "justify"],
      }),
      FontSize,
      // Phase 2: Tables
      Table.configure({
        resizable: true,
        HTMLAttributes: { class: "editor-table" },
      }),
      TableRow,
      TableHeader,
      TableCell,
      // Phase 3: Images
      Image.configure({
        inline: false,
        allowBase64: true,
      }),
      // Phase 4: Smart chips
      DateChip,
      SmartChip,
      // @mention suggestion (for @today inline preview)
      AtMention.configure({
        suggestion: {
          items: filterAtItems,
          command: executeAtCommand,
          render: atMentionRenderer,
        },
      }),
    ],
    [placeholder],
  );

  const editor = useEditor({
    extensions,
    content: initialContent,
    immediatelyRender: true,
    editorProps: {
      attributes: {
        class: "prose-editor focus:outline-none h-full",
        "data-no-drag": "",
      },
      // Handle pasted URLs → smart chips
      handlePaste(view, event) {
        const text = event.clipboardData?.getData("text/plain");
        if (text && isUrl(text.trim())) {
          const url = text.trim();
          const { tr } = view.state;
          const chipNode = view.state.schema.nodes.smartChip?.create({
            url,
            title: new URL(url).hostname.replace(/^www\./, ""),
            favicon: null,
            chipType: "link",
          });
          if (chipNode) {
            tr.replaceSelectionWith(chipNode);
            // Add a space after
            tr.insertText(" ");
            view.dispatch(tr);
            // Async: fetch real metadata and update the chip
            fetchUrlMetadata(url).then((meta) => {
              const { state } = view;
              const { tr: updateTr } = state;
              let updated = false;
              state.doc.descendants((node, pos) => {
                if (
                  updated ||
                  node.type.name !== "smartChip" ||
                  node.attrs.url !== url
                )
                  return;
                // Only update if title is still the hostname (not yet fetched)
                if (node.attrs.title === new URL(url).hostname.replace(/^www\./, "")) {
                  updateTr.setNodeMarkup(pos, undefined, {
                    ...node.attrs,
                    title: meta.title,
                    favicon: meta.favicon,
                    chipType: meta.chipType,
                  });
                  updated = true;
                }
              });
              if (updated) view.dispatch(updateTr);
            });
            return true;
          }
        }

        // Handle pasted images
        const items = event.clipboardData?.items;
        if (items) {
          for (const item of Array.from(items)) {
            if (item.type.startsWith("image/")) {
              const file = item.getAsFile();
              if (file) {
                event.preventDefault();
                compressImage(file, 1200).then((src) => {
                  view.dispatch(
                    view.state.tr.replaceSelectionWith(
                      view.state.schema.nodes.image!.create({ src }),
                    ),
                  );
                });
                return true;
              }
            }
          }
        }

        return false;
      },
      // Handle dropped images
      handleDrop(view, event) {
        const files = event.dataTransfer?.files;
        if (files && files.length > 0) {
          for (const file of Array.from(files)) {
            if (file.type.startsWith("image/")) {
              event.preventDefault();
              const pos = view.posAtCoords({ left: event.clientX, top: event.clientY });
              compressImage(file, 1200).then((src) => {
                const node = view.state.schema.nodes.image!.create({ src });
                const tr = view.state.tr.insert(pos?.pos ?? view.state.selection.from, node);
                view.dispatch(tr);
              });
              return true;
            }
          }
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      onUpdate(ed.getHTML());
    },
  });

  const cssVars = themeToCSS(theme);
  const hasBgImage = !!theme.bgImage;

  // Click anywhere in the editor area to focus — covers padding, empty space, etc.
  const handleClick = useCallback(() => {
    if (editor && !editor.isFocused) {
      editor.commands.focus();
    }
  }, [editor]);

  return (
    <div
      className="flex-1 overflow-auto min-h-0 relative rounded-lg cursor-text"
      data-no-drag
      onClick={handleClick}
      style={{
        ...cssVars,
        backgroundColor: theme.bgColor,
      } as React.CSSProperties}
    >
      {hasBgImage && (
        <div
          className="absolute inset-0 bg-cover bg-center rounded-lg pointer-events-none"
          style={{
            backgroundImage: `url(${theme.bgImage})`,
            opacity: theme.bgImageOpacity ?? 0.15,
          }}
        />
      )}
      <div className="relative h-full p-1">
        {editor && (
          <>
            <BubbleToolbar editor={editor} />
            <TableToolbar editor={editor} />
          </>
        )}
        <EditorContent editor={editor} className="h-full [&>.tiptap]:h-full [&>.tiptap]:outline-none" />
      </div>
    </div>
  );
}
