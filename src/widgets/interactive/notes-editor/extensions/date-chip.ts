/**
 * @today date chip — inline non-editable node that displays a formatted date.
 * Typing "@today " inserts a chip that always shows the current date.
 */

import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { DateChipView } from "./DateChipView.js";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    dateChip: {
      insertDateChip: (date?: string) => ReturnType;
    };
  }
}

export const DateChip = Node.create({
  name: "dateChip",
  group: "inline",
  inline: true,
  atom: true,

  addAttributes() {
    return {
      date: { default: "today" },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="date-chip"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, { "data-type": "date-chip" }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(DateChipView);
  },

  addCommands() {
    return {
      insertDateChip:
        (date?: string) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { date: date ?? "today" },
          }),
    };
  },

});
