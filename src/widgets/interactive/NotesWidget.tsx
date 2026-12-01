import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { FileText, Loader2, Lock, AlertTriangle, RotateCcw } from "lucide-react";
import type { WidgetConfig } from "@/core/types/widget.js";
import { RichNotesEditor, type ExternalContent } from "./notes-editor/RichNotesEditor.js";
import { resolveTheme } from "./notes-editor/themes.js";
import { EmptyState } from "@/widgets/displays/EmptyState.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import {
  readWidgetValue,
  decodeWidgetRaw,
  writeWidgetValue,
  subscribeWidgetKey,
  describeSaveError,
  useFlushOnHide,
} from "./widget-storage.js";

const NOTES_PREFIX = "widget-notes:";
const SAVE_DEBOUNCE_MS = 400;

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

type LoadState =
  | { status: "loading" }
  | { status: "ready"; html: string }
  | { status: "locked" }
  | { status: "error" };

export function NotesWidget({ config }: { config: WidgetConfig }) {
  const storageKey = NOTES_PREFIX + config.instanceId;
  const [load, setLoad] = useState<LoadState>({ status: "loading" });
  const [reloadNonce, setReloadNonce] = useState(0);
  const [wordCount, setWordCount] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [external, setExternal] = useState<ExternalContent | null>(null);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** HTML typed but not yet handed to storage. */
  const pendingRef = useRef<string | null>(null);
  /** Last HTML we know is in storage (loaded or saved). */
  const lastSavedRef = useRef<string>("");
  /** Writes started but not yet confirmed. */
  const inFlightRef = useRef(0);

  // Settings show word count on by default, so the widget must too.
  const showWordCount = config.displayOptions.showWordCount !== false;
  const theme = useMemo(() => resolveTheme(config.displayOptions), [config.displayOptions]);

  // ─── Load ──────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    setLoad({ status: "loading" });
    readWidgetValue(storageKey).then((res) => {
      if (cancelled) return;
      if (res.status === "ok") {
        const html = migratePlainTextToHtml(res.text ?? "");
        lastSavedRef.current = html;
        setWordCount(wordCountFromHtml(html));
        setLoad({ status: "ready", html });
      } else {
        setLoad({ status: res.status });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [storageKey, reloadNonce]);

  // ─── Save ──────────────────────────────────────────────
  const flush = useCallback(() => {
    clearTimeout(saveTimerRef.current);
    const html = pendingRef.current;
    if (html === null) return;
    // Widget was just removed — don't resurrect its storage key.
    if (!useWidgetStore.getState().widgets.some((w) => w.instanceId === config.instanceId)) return;
    pendingRef.current = null;
    inFlightRef.current++;
    writeWidgetValue(storageKey, html)
      .then(() => {
        lastSavedRef.current = html;
        setSaveError(null);
      })
      .catch((e) => {
        // Keep the unsaved text queued (unless newer edits replaced it).
        if (pendingRef.current === null) pendingRef.current = html;
        setSaveError(describeSaveError(e));
      })
      .finally(() => {
        inFlightRef.current--;
      });
  }, [storageKey, config.instanceId]);

  // Flush instead of dropping the pending save on unmount (page switch,
  // settings change, tab close) — the old code cleared the timer here.
  useEffect(() => () => flush(), [flush]);
  useFlushOnHide(flush);

  const handleUpdate = useCallback(
    (html: string) => {
      pendingRef.current = html;
      // Counting scans the whole HTML (images included) — skip it when hidden.
      if (showWordCount) setWordCount(wordCountFromHtml(html));
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(flush, SAVE_DEBOUNCE_MS);
    },
    [flush, showWordCount],
  );

  // Turning the counter on in settings: count the current text right away.
  useEffect(() => {
    if (showWordCount) setWordCount(wordCountFromHtml(pendingRef.current ?? lastSavedRef.current));
  }, [showWordCount]);

  // ─── Cross-tab sync ────────────────────────────────────
  // Another tab saved this note: adopt its content unless we hold unsaved
  // edits of our own (those win and overwrite on the next save).
  const ready = load.status === "ready";
  useEffect(() => {
    if (!ready) return;
    return subscribeWidgetKey(storageKey, (raw) => {
      void decodeWidgetRaw(raw).then((res) => {
        if (res.status !== "ok" || pendingRef.current !== null || inFlightRef.current > 0) return;
        const html = migratePlainTextToHtml(res.text ?? "");
        if (html === lastSavedRef.current) return;
        lastSavedRef.current = html;
        setWordCount(wordCountFromHtml(html));
        setExternal({ html, rev: Date.now() });
      });
    });
  }, [ready, storageKey]);

  // ─── Render ────────────────────────────────────────────
  if (load.status === "loading") {
    return (
      <div className="h-full flex items-center justify-center text-surface-500" role="status" aria-label="Loading note">
        <Loader2 size={16} className="animate-spin" />
      </div>
    );
  }

  if (load.status === "locked") {
    return (
      <EmptyState
        icon={Lock}
        title="This note is locked"
        description="Reload the tab and unlock the vault to edit it."
      />
    );
  }

  if (load.status === "error") {
    return (
      <EmptyState
        icon={AlertTriangle}
        tone="danger"
        title="Couldn't open this note"
        description="Your text is still saved. Try loading it again."
        action={{ label: "Try again", onClick: () => setReloadNonce((n) => n + 1) }}
      />
    );
  }

  return (
    <div className="h-full flex flex-col">
      <RichNotesEditor
        initialContent={load.html}
        externalContent={external}
        onUpdate={handleUpdate}
        placeholder="Type '/' for commands or '@today' for a date"
        theme={theme}
      />
      {saveError && (
        <div
          role="alert"
          className="flex items-center gap-2 mt-1 px-2 py-1 rounded-md bg-danger-muted ring-1 ring-danger-subtle text-xs text-surface-200"
        >
          <AlertTriangle size={12} className="text-danger-default shrink-0" />
          <span className="flex-1 min-w-0">{saveError}</span>
          <button
            onClick={() => {
              if (pendingRef.current === null) return setSaveError(null);
              flush();
            }}
            className="flex items-center gap-1 shrink-0 px-1.5 py-0.5 rounded-md font-medium text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
          >
            <RotateCcw size={12} />
            Retry
          </button>
        </div>
      )}
      {showWordCount && (
        <div className="flex items-center pt-1 mt-1 border-t border-surface-800/30">
          <div className="flex items-center gap-1 text-surface-500">
            <FileText size={12} />
            <span className="text-xs tabular-nums">
              {wordCount > 0 ? `${wordCount.toLocaleString()} word${wordCount === 1 ? "" : "s"}` : "Empty"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
