import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { FileText } from "lucide-react";
import type { WidgetConfig } from "@/core/types/widget.js";
import { RichNotesEditor } from "./notes-editor/RichNotesEditor.js";
import { resolveTheme } from "./notes-editor/themes.js";

const NOTES_PREFIX = "widget-notes:";

function getStorage() {
  if (typeof chrome !== "undefined" && chrome.storage) return chrome.storage.local;
  return null;
}

async function loadNotes(instanceId: string): Promise<string> {
  const storage = getStorage();
  const key = NOTES_PREFIX + instanceId;
  if (storage) {
    const result = await storage.get(key);
    const raw = result[key];
    if (!raw) return "";

    // Encrypted value — decrypt first
    if (typeof raw === "object" && raw !== null && (raw as any).__encrypted) {
      const { decryptValue } = await import("@/core/crypto/vault.js");
      const plaintext = await decryptValue(raw);
      return plaintext ?? "";
    }

    return raw as string;
  }
  return localStorage.getItem(key) ?? "";
}

async function saveNotes(instanceId: string, content: string): Promise<void> {
  const storage = getStorage();
  const key = NOTES_PREFIX + instanceId;
  if (storage) {
    const { encryptValue } = await import("@/core/crypto/vault.js");
    const value = await encryptValue(content);
    await storage.set({ [key]: value });
  } else {
    localStorage.setItem(key, content);
  }
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function migratePlainTextToHtml(content: string): string {
  if (!content) return "";
  if (content.trimStart().startsWith("<") || /<[a-z][\s\S]*?>/i.test(content)) {
    return content;
  }
  return content
    .split("\n")
    .map((line) => (line.trim() ? `<p>${escapeHtml(line)}</p>` : "<p></p>"))
    .join("");
}

function wordCountFromHtml(html: string): number {
  const text = html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ");
  return text.split(/\s+/).filter(Boolean).length;
}

export function NotesWidget({ config }: { config: WidgetConfig }) {
  const [initialHtml, setInitialHtml] = useState<string | null>(null);
  const [currentHtml, setCurrentHtml] = useState("");
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const showWordCount = config.displayOptions.showWordCount === true;
  const theme = useMemo(() => resolveTheme(config.displayOptions), [config.displayOptions]);

  useEffect(() => {
    loadNotes(config.instanceId).then((raw) => {
      const html = migratePlainTextToHtml(raw);
      setInitialHtml(html);
      setCurrentHtml(html);
    });
  }, [config.instanceId]);

  const handleUpdate = useCallback(
    (html: string) => {
      setCurrentHtml(html);
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        saveNotes(config.instanceId, html);
      }, 500);
    },
    [config.instanceId],
  );

  useEffect(() => () => clearTimeout(saveTimerRef.current), []);

  if (initialHtml === null) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-sm">
        Loading...
      </div>
    );
  }

  const wordCount = wordCountFromHtml(currentHtml);

  return (
    <div className="h-full flex flex-col">
      <RichNotesEditor
        initialContent={initialHtml}
        onUpdate={handleUpdate}
        placeholder="Type '/' for commands..."
        theme={theme}
      />
      {showWordCount && (
        <div className="flex items-center justify-between pt-1 border-t border-surface-800/30">
          <div className="flex items-center gap-1 text-surface-600">
            <FileText size={12} />
            <span className="text-[10px]">
              {wordCount > 0 ? `${wordCount} words` : "Empty"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
