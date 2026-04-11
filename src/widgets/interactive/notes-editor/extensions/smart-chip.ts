/**
 * Smart chip node — inline non-editable chip that shows a favicon + title for URLs.
 * Auto-inserted when a URL is pasted, with async metadata fetching.
 */

import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { SmartChipView } from "./SmartChipView.js";

export type ChipType = "link" | "gdocs" | "gsheets" | "gslides" | "maps" | "youtube" | "github";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    smartChip: {
      insertSmartChip: (attrs: {
        url: string;
        title?: string;
        favicon?: string | null;
        chipType?: ChipType;
      }) => ReturnType;
    };
  }
}

export const SmartChip = Node.create({
  name: "smartChip",
  group: "inline",
  inline: true,
  atom: true,

  addAttributes() {
    return {
      url: { default: "" },
      title: { default: "" },
      favicon: { default: null },
      chipType: { default: "link" },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="smart-chip"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, { "data-type": "smart-chip" }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SmartChipView);
  },

  addCommands() {
    return {
      insertSmartChip:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs,
          }),
    };
  },
});
