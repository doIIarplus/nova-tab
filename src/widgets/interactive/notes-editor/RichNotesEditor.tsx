import { useMemo, useCallback } from "react";
import { useEditor, EditorContent, ReactRenderer } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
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
import { BubbleToolbar } from "./BubbleToolbar.js";
import { type NotesTheme, themeToCSS } from "./themes.js";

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
  props: SuggestionProps<SlashCommandItem>,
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

export function RichNotesEditor({
  initialContent,
  onUpdate,
  placeholder = "Type '/' for commands...",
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
        {editor && <BubbleToolbar editor={editor} />}
        <EditorContent editor={editor} className="h-full [&>.tiptap]:h-full [&>.tiptap]:outline-none" />
      </div>
    </div>
  );
}
