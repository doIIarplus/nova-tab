import { Extension } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import Suggestion, { type SuggestionOptions } from "@tiptap/suggestion";

export const AtMentionPluginKey = new PluginKey("atMention");

export const AtMention = Extension.create<{ suggestion: Partial<SuggestionOptions> }>({
  name: "atMention",

  addOptions() {
    return {
      suggestion: {
        char: "@",
        startOfLine: false,
        pluginKey: AtMentionPluginKey,
      },
    };
  },

  addProseMirrorPlugins() {
    return [
      Suggestion({
        editor: this.editor,
        ...this.options.suggestion,
      }),
    ];
  },
});
