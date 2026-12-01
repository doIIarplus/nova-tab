import { memo, useMemo, useCallback, useEffect, useRef } from "react";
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
import type { Editor, EditorOptions, Range } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";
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

/** Content saved by another tab; `rev` changes each time it should be applied. */
export interface ExternalContent {
  html: string;
  rev: number;
}

interface RichNotesEditorProps {
  initialContent: string;
  /** Replaces the document (without emitting onUpdate) whenever `rev` changes. */
  externalContent?: ExternalContent | null;
  onUpdate: (html: string) => void;
  placeholder?: string;
  theme: NotesTheme;
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Insert a compressed image at `pos` (or the selection), ignoring failures and destroyed views. */
function insertImage(view: EditorView, file: File, pos?: number) {
  compressImage(file, 1200)
    .then((src) => {
      if (view.isDestroyed) return;
      const node = view.state.schema.nodes.image!.create({ src });
      const tr =
        pos !== undefined
          ? view.state.tr.insert(Math.min(pos, view.state.doc.content.size), node)
          : view.state.tr.replaceSelectionWith(node);
      view.dispatch(tr);
    })
    .catch(() => {
      /* unreadable image — nothing to insert */
    });
}

const editorProps: EditorOptions["editorProps"] = {
  attributes: {
    class: "prose-editor focus:outline-none h-full",
    "data-no-drag": "",
  },
  // Handle pasted URLs → smart chips (or a link over selected text)
  handlePaste(view, event) {
    const text = event.clipboardData?.getData("text/plain");
    const inCode = view.state.selection.$from.parent.type.spec.code;
    if (text && !inCode && isUrl(text.trim())) {
      const url = text.trim();
      const { state } = view;

      // Pasting a URL over selected text links that text instead of replacing it.
      if (!state.selection.empty && state.schema.marks.link) {
        const { from, to } = state.selection;
        view.dispatch(state.tr.addMark(from, to, state.schema.marks.link.create({ href: url })));
        return true;
      }

      const fallbackTitle = hostnameOf(url);
      const chipNode = state.schema.nodes.smartChip?.create({
        url,
        title: fallbackTitle,
        favicon: null,
        chipType: "link",
      });
      if (chipNode) {
        const tr = state.tr.replaceSelectionWith(chipNode);
        tr.insertText(" ");
        view.dispatch(tr);
        // Async: fetch real metadata and update the chip
        fetchUrlMetadata(url)
          .then((meta) => {
            if (view.isDestroyed) return;
            const { state: current } = view;
            const updateTr = current.tr;
            let updated = false;
            current.doc.descendants((node, pos) => {
              if (updated || node.type.name !== "smartChip" || node.attrs.url !== url) return;
              // Only update if title is still the hostname (not yet fetched)
              if (node.attrs.title === fallbackTitle) {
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
          })
          .catch(() => {
            /* keep the hostname chip */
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
            insertImage(view, file);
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
          insertImage(view, file, pos?.pos ?? view.state.selection.from);
          return true;
        }
      }
    }
    return false;
  },
};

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
          props: { items: props.items, command: props.command, query: props.query },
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
            props: { items: props.items, command: props.command, query: props.query },
            editor: props.editor,
          });
          popup.appendChild(component.element);
        } else {
          component?.updateProps({ items: props.items, command: props.command, query: props.query });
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

export const RichNotesEditor = memo(function RichNotesEditor({
  initialContent,
  externalContent,
  onUpdate,
  placeholder = "Type '/' for commands or '@today' for a date",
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
    // Module-level constant: a fresh object each render made useEditor call
    // setOptions()/view.setProps() on every keystroke.
    editorProps,
    onUpdate: ({ editor: ed }) => {
      onUpdate(ed.getHTML());
    },
  });

  // Another tab saved this note — swap the document in without echoing an
  // update back, and keep the caret roughly where it was.
  const appliedRevRef = useRef<number | null>(null);
  useEffect(() => {
    if (!editor || editor.isDestroyed || !externalContent) return;
    if (appliedRevRef.current === externalContent.rev) return;
    appliedRevRef.current = externalContent.rev;
    if (editor.getHTML() === externalContent.html) return;
    const { from } = editor.state.selection;
    editor.commands.setContent(externalContent.html, { emitUpdate: false });
    const max = editor.state.doc.content.size;
    editor.commands.setTextSelection(Math.max(0, Math.min(from, max)));
  }, [editor, externalContent]);

  const cssVars = themeToCSS(theme);
  const hasBgImage = !!theme.bgImage;

  // Clicking the padding / empty space below the text puts the caret at the
  // end — without scrolling the page or the widget (STYLE_GUIDE §10).
  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      if (!editor || editor.isDestroyed || editor.isFocused) return;
      // React bubbles clicks from portals (toolbars, pickers) through here too;
      // only react to clicks physically inside this box, outside the text.
      const target = e.target as HTMLElement;
      if (!e.currentTarget.contains(target) || target.closest(".ProseMirror")) return;
      editor.commands.focus("end", { scrollIntoView: false });
    },
    [editor],
  );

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
            backgroundImage: `url(${JSON.stringify(theme.bgImage)})`,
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
});
