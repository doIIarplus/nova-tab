import { useState, useRef, useEffect, useCallback, useMemo, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog.js";
import {
  Send,
  Loader2,
  Plus,
  MessageSquare,
  ChevronDown,
  Trash2,
  Sparkles,
  User,
  Bot,
  KeyRound,
  Check,
  Copy,
  RotateCcw,
  AlertTriangle,
  Lock,
  Square,
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetConfig } from "@/core/types/widget.js";
import { getApiKey } from "@/core/auth/api-key-store.js";
import { ClaudeConnector } from "@/connectors/claude/claude-connector.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { EmptyState } from "@/widgets/displays/EmptyState.js";
import {
  readWidgetValue,
  decodeWidgetRaw,
  writeWidgetValue,
  parseStoredJson,
  subscribeWidgetKey,
  describeSaveError,
  useFlushOnHide,
} from "./widget-storage.js";

// ─── Types ───────────────────────────────────────────────
// Stored shape — keep backward compatible (fields may only be added as optional).

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  tokens?: { input: number; output: number };
  /** Local error notice — shown in the thread, never sent to the API. */
  error?: boolean;
}

interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

interface ChatState {
  conversations: Conversation[];
  activeId: string | null;
}

// ─── Constants ───────────────────────────────────────────

const CHAT_PREFIX = "widget-chat:";
const SAVE_DEBOUNCE_MS = 300;
/** Rough cap on history sent per request (~50k tokens) so long chats don't hit the context limit. */
const MAX_HISTORY_CHARS = 200_000;
const claude = new ClaudeConnector();

export const MODELS = [
  { id: "claude-haiku-4-5-20251001", label: "Haiku 4.5", description: "Fastest" },
  { id: "claude-sonnet-5", label: "Sonnet 5", description: "Fast and smart" },
  { id: "claude-opus-5", label: "Opus 5", description: "Most capable" },
] as const;

/**
 * Web search tool matching the model: the dynamic-filtering variant only
 * exists on Opus/Sonnet 4.6+ and the 5.x / Fable / Mythos families. Haiku 4.5
 * (the default model here) needs the basic variant.
 */
function webSearchTool(model: string) {
  const dynamic = /^claude-(opus-(4-[6-9]|[5-9])|sonnet-(4-[6-9]|[5-9])|fable|mythos)/.test(model);
  return dynamic
    ? { type: "web_search_20260209", name: "web_search", allowed_callers: ["direct"] }
    : { type: "web_search_20250305", name: "web_search" };
}

// ─── State helpers ───────────────────────────────────────

function newId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeConversation(): Conversation {
  const now = Date.now();
  return { id: newId("conv"), title: "New chat", messages: [], createdAt: now, updatedAt: now };
}

/** Accept whatever is in storage and return a usable state (never throws). */
function normalizeChatState(value: unknown): ChatState {
  const v = (value ?? {}) as Partial<ChatState>;
  const conversations = Array.isArray(v.conversations)
    ? v.conversations.filter(
        (c): c is Conversation => !!c && typeof c.id === "string" && Array.isArray(c.messages),
      )
    : [];
  if (conversations.length === 0) {
    const conv = makeConversation();
    return { conversations: [conv], activeId: conv.id };
  }
  const activeId =
    typeof v.activeId === "string" && conversations.some((c) => c.id === v.activeId)
      ? v.activeId
      : conversations[0]!.id;
  return { conversations, activeId };
}

/** Older builds stored failures as plain assistant text starting with "Error:". */
function isErrorMessage(m: ChatMessage) {
  return m.error === true || (m.role === "assistant" && !m.tokens && m.content.startsWith("Error: "));
}

/** History as the API should see it: no error notices, no empty turns, bounded size, user first. */
function buildApiMessages(history: ChatMessage[]) {
  const usable = history.filter((m) => !isErrorMessage(m) && m.content.trim() !== "");
  const kept: ChatMessage[] = [];
  let chars = 0;
  for (let i = usable.length - 1; i >= 0; i--) {
    const m = usable[i]!;
    if (kept.length > 0 && chars + m.content.length > MAX_HISTORY_CHARS) break;
    kept.unshift(m);
    chars += m.content.length;
  }
  while (kept.length > 0 && kept[0]!.role !== "user") kept.shift();
  return kept.map((m) => ({ role: m.role, content: m.content }));
}

function titleFrom(text: string) {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > 50 ? oneLine.slice(0, 50).trimEnd() + "…" : oneLine;
}

/** What happened + what to do (STYLE_GUIDE §11). */
function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  const match = /Claude API error: (\d{3})(?: — (.*))?/s.exec(msg);
  const status = match ? Number(match[1]) : 0;
  const detail = match?.[2]?.trim();
  if (status === 401 || status === 403)
    return "Claude rejected your API key. Update it with the key button above, then retry.";
  if (status === 404) return "That model isn't available for your API key. Pick another model below and retry.";
  if (status === 429) return "You've hit Claude's rate limit. Wait a moment, then retry.";
  if (status === 529 || status === 503) return "Claude is overloaded right now. Retry in a moment.";
  if (status >= 500) return "Claude had a server error. Retry in a moment.";
  if (status === 400) return `Claude couldn't process that request${detail ? ` — ${detail}` : "."}`;
  if (/failed to fetch|networkerror|network request failed|load failed/i.test(msg))
    return "Couldn't reach Claude — check your connection and retry.";
  return `Something went wrong talking to Claude — ${msg}`;
}

// ─── Markdown rendering ──────────────────────────────────
// Everything renders through React text nodes (escaped); links are limited to
// http(s) so model output can't smuggle in javascript: URLs.

const INLINE_RE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"])/g;

function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-accent-400 underline underline-offset-2 hover:text-accent-500 [overflow-wrap:anywhere]"
    >
      {children}
    </a>
  );
}

function formatInline(text: string): React.ReactNode {
  const parts = text.split(INLINE_RE);
  return parts.map((part, i) => {
    if (!part) return null;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={i} className="font-semibold text-surface-100">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={i} className="bg-surface-800/80 px-1 py-0.5 rounded-md text-accent-400 font-mono">
          {part.slice(1, -1)}
        </code>
      );
    }
    const md = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(part);
    if (md) return <ExternalLink key={i} href={md[2]!}>{md[1]}</ExternalLink>;
    if (/^https?:\/\//.test(part)) return <ExternalLink key={i} href={part}>{part}</ExternalLink>;
    return part;
  });
}

function renderMarkdown(text: string) {
  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];
  let orderedItems: string[] = [];
  let inCodeBlock = false;
  let codeContent = "";
  let codeLang = "";

  const flushList = () => {
    if (listItems.length > 0) {
      elements.push(
        <ul key={`ul-${elements.length}`} className="list-disc list-outside pl-4 space-y-0.5 my-1">
          {listItems.map((item, i) => (
            <li key={i} className="text-surface-300 text-sm leading-relaxed">
              {formatInline(item)}
            </li>
          ))}
        </ul>,
      );
      listItems = [];
    }
    if (orderedItems.length > 0) {
      elements.push(
        <ol key={`ol-${elements.length}`} className="list-decimal list-outside pl-4 space-y-0.5 my-1">
          {orderedItems.map((item, i) => (
            <li key={i} className="text-surface-300 text-sm leading-relaxed">
              {formatInline(item)}
            </li>
          ))}
        </ol>,
      );
      orderedItems = [];
    }
  };

  const flushCode = () => {
    elements.push(
      <pre
        key={`code-${elements.length}`}
        className="bg-surface-950/60 rounded-lg p-3 text-sm text-surface-300 overflow-x-auto my-1.5 font-mono border border-surface-800/50"
      >
        {codeLang && <div className="text-xs font-sans font-medium text-surface-500 mb-1.5">{codeLang}</div>}
        <code>{codeContent}</code>
      </pre>,
    );
    codeContent = "";
    codeLang = "";
    inCodeBlock = false;
  };

  for (const line of lines) {
    if (line.trimStart().startsWith("```")) {
      if (inCodeBlock) {
        flushCode();
      } else {
        flushList();
        codeLang = line.trimStart().slice(3).trim();
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeContent += (codeContent ? "\n" : "") + line;
      continue;
    }

    if (line.startsWith("# ")) {
      flushList();
      elements.push(
        <h3 key={elements.length} className="text-base font-semibold text-surface-100 mt-2 mb-0.5">
          {formatInline(line.slice(2))}
        </h3>,
      );
    } else if (line.startsWith("## ")) {
      flushList();
      elements.push(
        <h4 key={elements.length} className="text-base font-semibold text-surface-100 mt-1.5 mb-0.5">
          {formatInline(line.slice(3))}
        </h4>,
      );
    } else if (/^#{3,6} /.test(line)) {
      flushList();
      elements.push(
        <h5 key={elements.length} className="text-sm font-semibold text-surface-200 mt-1 mb-0.5">
          {formatInline(line.replace(/^#{3,6} /, ""))}
        </h5>,
      );
    } else if (/^\s*[-*] /.test(line)) {
      if (orderedItems.length > 0) flushList();
      listItems.push(line.replace(/^\s*[-*] /, ""));
    } else if (/^\s*\d+\. /.test(line)) {
      if (listItems.length > 0) flushList();
      orderedItems.push(line.replace(/^\s*\d+\. /, ""));
    } else if (/^(-{3,}|\*{3,})\s*$/.test(line)) {
      flushList();
      elements.push(<hr key={elements.length} className="border-surface-800 my-2" />);
    } else if (line.startsWith("> ")) {
      flushList();
      elements.push(
        <blockquote key={elements.length} className="border-l-2 border-surface-700 pl-2.5 my-1 text-sm text-surface-400">
          {formatInline(line.slice(2))}
        </blockquote>,
      );
    } else if (line.trim() === "") {
      flushList();
    } else {
      flushList();
      elements.push(
        <p key={elements.length} className="text-sm leading-relaxed my-0.5">
          {formatInline(line)}
        </p>,
      );
    }
  }
  flushList();
  // A reply cut off by max_tokens can end inside a code block — still show it.
  if (inCodeBlock) flushCode();

  return <>{elements}</>;
}

// ─── Time formatting ─────────────────────────────────────

function formatTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const diffMins = Math.floor((now.getTime() - d.getTime()) / 60000);

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;

  const sameDay = (a: Date, b: Date) =>
    a.getDate() === b.getDate() && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();

  if (sameDay(d, now)) return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (sameDay(d, yesterday)) return "Yesterday";

  return d.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

const iconButton =
  "rounded-lg transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";

// ─── Component ───────────────────────────────────────────

export function ChatWidget({ config }: { config: WidgetConfig }) {
  const storageKey = CHAT_PREFIX + config.instanceId;

  const [chatState, setChatState] = useState<ChatState | null>(null);
  const [loadStatus, setLoadStatus] = useState<"loading" | "ready" | "locked" | "error">("loading");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [input, setInput] = useState("");
  /** Conversation awaiting a reply (one request at a time). */
  const [pendingConvId, setPendingConvId] = useState<string | null>(null);
  const [apiKey, setApiKeyState] = useState<string | null>(null);
  const [keyLoaded, setKeyLoaded] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [keyInput, setKeyInput] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [showKeyEditor, setShowKeyEditor] = useState(false);
  const [showModelPicker, setShowModelPicker] = useState(false);
  const [pickerPos, setPickerPos] = useState<{ top: number; left: number } | null>(null);

  const modelPickerRef = useRef<HTMLDivElement>(null);
  const modelBtnRef = useRef<HTMLButtonElement>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  const historyBtnRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Source of truth for async work: replies can land after a re-render or even
  // after unmount, so they must not depend on a stale closure.
  const stateRef = useRef<ChatState | null>(null);
  const dirtyRef = useRef(false);
  const pendingRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  // Cancel an in-flight reply when the widget unmounts (page switch, removal).
  useEffect(() => () => abortRef.current?.abort(), []);
  const mountedRef = useRef(true);

  const updateWidget = useWidgetStore((s) => s.updateWidget);

  const model = (config.displayOptions.model as string) ?? "claude-haiku-4-5-20251001";
  const systemPrompt =
    (config.displayOptions.systemPrompt as string) ||
    "You are a helpful assistant on the user's browser new tab page. Be concise.";
  const maxTokens = (config.displayOptions.maxTokens as number) || 1024;
  const welcomeMessage = (config.displayOptions.welcomeMessage as string) || "Ask Claude anything";

  // ─── API key ───────────────────────────────────────────
  const loadKey = useCallback(() => {
    getApiKey("claude")
      .then((k) => setApiKeyState(k))
      .catch(() => setApiKeyState(null))
      .finally(() => setKeyLoaded(true));
  }, []);

  useEffect(() => {
    loadKey();
    // Pick up a key saved elsewhere (connector manager, another tab).
    if (typeof chrome === "undefined" || !chrome.storage?.onChanged) return;
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "local" && "apikey:claude" in changes) loadKey();
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, [loadKey]);

  // ─── Load chat state ───────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    setLoadStatus("loading");
    readWidgetValue(storageKey).then((res) => {
      if (cancelled) return;
      if (res.status !== "ok") {
        setLoadStatus(res.status);
        return;
      }
      const parsed = parseStoredJson<ChatState>(res.text);
      if (res.text && !parsed) {
        // Unreadable — don't silently overwrite it with an empty history.
        setLoadStatus("error");
        return;
      }
      const state = normalizeChatState(parsed);
      stateRef.current = state;
      setChatState(state);
      setLoadStatus("ready");
    });
    return () => {
      cancelled = true;
    };
  }, [storageKey, reloadNonce]);

  // ─── Persistence ───────────────────────────────────────
  const flush = useCallback(() => {
    clearTimeout(saveTimerRef.current);
    const snapshot = stateRef.current;
    if (!dirtyRef.current || !snapshot) return;
    // Don't resurrect storage for a widget that was just removed.
    if (!mountedRef.current && !useWidgetStore.getState().widgets.some((w) => w.instanceId === config.instanceId)) {
      return;
    }
    dirtyRef.current = false;
    writeWidgetValue(storageKey, snapshot)
      .then(() => setSaveError(null))
      .catch((e) => {
        dirtyRef.current = true;
        setSaveError(describeSaveError(e));
      });
  }, [storageKey, config.instanceId]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      flush(); // the old cleanup cleared the timer and dropped the last change
    };
  }, [flush]);
  useFlushOnHide(flush);

  const updateState = useCallback(
    (updater: (state: ChatState) => ChatState) => {
      const prev = stateRef.current;
      if (!prev) return;
      const next = updater(prev);
      if (next === prev) return;
      stateRef.current = next;
      setChatState(next);
      dirtyRef.current = true;
      clearTimeout(saveTimerRef.current);
      if (mountedRef.current) saveTimerRef.current = setTimeout(flush, SAVE_DEBOUNCE_MS);
      else flush(); // a reply arrived after unmount — save it right away
    },
    [flush],
  );

  // ─── Cross-tab sync ────────────────────────────────────
  useEffect(() => {
    if (loadStatus !== "ready") return;
    return subscribeWidgetKey(storageKey, (raw) => {
      void decodeWidgetRaw(raw).then((res) => {
        // Local unsaved changes or an in-flight reply win; they save next.
        if (res.status !== "ok" || dirtyRef.current || pendingRef.current) return;
        const incoming = parseStoredJson<ChatState>(res.text);
        if (!incoming) return;
        const next = normalizeChatState(incoming);
        const current = stateRef.current;
        if (current?.activeId && next.conversations.some((c) => c.id === current.activeId)) {
          next.activeId = current.activeId;
        }
        stateRef.current = next;
        setChatState(next);
      });
    });
  }, [loadStatus, storageKey]);

  // ─── Derived ───────────────────────────────────────────
  const activeConversation = useMemo(
    () => chatState?.conversations.find((c) => c.id === chatState.activeId) ?? null,
    [chatState],
  );
  const messages = activeConversation?.messages ?? [];
  const isWaitingHere = !!pendingConvId && pendingConvId === activeConversation?.id;
  const busy = !!pendingConvId;

  // Keep the thread pinned to the latest message. Scroll the container itself —
  // scrollIntoView() also scrolled the whole page to this widget on load.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chatState?.activeId, messages.length, isWaitingHere]);

  // Auto-resize textarea
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 120) + "px";
  }, [input]);

  // Close popovers on outside click / Escape
  useEffect(() => {
    if (!showModelPicker && !showHistory) return;
    const onMouseDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (
        showModelPicker &&
        !modelPickerRef.current?.contains(t) &&
        !modelBtnRef.current?.contains(t)
      ) {
        setShowModelPicker(false);
      }
      if (showHistory && !historyRef.current?.contains(t) && !historyBtnRef.current?.contains(t)) {
        // Clicks inside the delete confirmation must not close the list behind it.
        if (!(t instanceof Element && t.closest("[role='dialog'], [role='alertdialog']"))) setShowHistory(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || confirmDeleteId) return;
      if (showModelPicker) {
        setShowModelPicker(false);
        modelBtnRef.current?.focus({ preventScroll: true });
      } else if (showHistory) {
        setShowHistory(false);
        historyBtnRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showModelPicker, showHistory, confirmDeleteId]);

  // Position the portaled picker above the button
  useLayoutEffect(() => {
    if (!showModelPicker || !modelBtnRef.current) return;
    const rect = modelBtnRef.current.getBoundingClientRect();
    setPickerPos({ top: rect.top, left: Math.max(8, Math.min(rect.left, window.innerWidth - 196)) });
  }, [showModelPicker]);

  const modelLabel = MODELS.find((m) => m.id === model)?.label ?? model;

  const changeModel = useCallback(
    (modelId: string) => {
      updateWidget(config.instanceId, {
        displayOptions: { ...config.displayOptions, model: modelId },
      });
      setShowModelPicker(false);
      modelBtnRef.current?.focus({ preventScroll: true });
    },
    [updateWidget, config.instanceId, config.displayOptions],
  );

  // ─── Conversation actions ──────────────────────────────
  const focusInput = () => textareaRef.current?.focus({ preventScroll: true });

  const newChat = useCallback(() => {
    const current = stateRef.current;
    const active = current?.conversations.find((c) => c.id === current.activeId);
    setShowHistory(false);
    setInput("");
    // Already on an empty chat — don't pile up blank "New chat" entries.
    if (active && active.messages.length === 0) {
      focusInput();
      return;
    }
    const conv = makeConversation();
    updateState((s) => ({ conversations: [conv, ...s.conversations], activeId: conv.id }));
    requestAnimationFrame(focusInput);
  }, [updateState]);

  const switchConversation = useCallback(
    (id: string) => {
      updateState((s) => (s.activeId === id ? s : { ...s, activeId: id }));
      setShowHistory(false);
    },
    [updateState],
  );

  const deleteConversation = useCallback(
    (id: string) => {
      updateState((s) => {
        const filtered = s.conversations.filter((c) => c.id !== id);
        let activeId = s.activeId;
        if (filtered.length === 0) {
          const conv = makeConversation();
          filtered.push(conv);
          activeId = conv.id;
        } else if (activeId === id) {
          activeId = [...filtered].sort((a, b) => b.updatedAt - a.updatedAt)[0]!.id;
        }
        return { conversations: filtered, activeId };
      });
    },
    [updateState],
  );

  const appendMessage = useCallback(
    (convId: string, msg: ChatMessage) => {
      updateState((s) => {
        if (!s.conversations.some((c) => c.id === convId)) return s; // deleted meanwhile
        return {
          ...s,
          conversations: s.conversations.map((c) =>
            c.id === convId ? { ...c, messages: [...c.messages, msg], updatedAt: Date.now() } : c,
          ),
        };
      });
    },
    [updateState],
  );

  const saveKey = async () => {
    const key = keyInput.trim();
    if (!key || savingKey) return;
    setSavingKey(true);
    setKeyError(null);
    try {
      const { setApiKey } = await import("@/core/auth/api-key-store.js");
      await setApiKey("claude", key);
      setApiKeyState(key);
      setKeyInput("");
      setShowKeyEditor(false);
    } catch (e) {
      setKeyError(
        /vault is locked/i.test(e instanceof Error ? e.message : "")
          ? "Couldn't save the key — the vault is locked. Reload the tab to unlock it."
          : "Couldn't save the key. Try again.",
      );
    } finally {
      setSavingKey(false);
    }
  };

  /** Send `history` for conversation `convId` and append the reply there. */
  const requestReply = useCallback(
    async (convId: string, history: ChatMessage[]) => {
      if (!apiKey || pendingRef.current) return;
      pendingRef.current = convId;
      setPendingConvId(convId);
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const result = await claude.sendChat(apiKey, buildApiMessages(history), {
          model,
          systemPrompt,
          maxTokens,
          tools: [webSearchTool(model)],
          signal: controller.signal,
        });
        const text = result.text.trim();
        appendMessage(
          convId,
          text
            ? {
                id: newId("msg"),
                role: "assistant",
                content: result.text,
                timestamp: Date.now(),
                tokens: { input: result.inputTokens, output: result.outputTokens },
              }
            : {
                id: newId("msg"),
                role: "assistant",
                content: "Claude sent back an empty reply. Retry, or raise max tokens in widget settings.",
                timestamp: Date.now(),
                error: true,
              },
        );
      } catch (e) {
        // User pressed Stop (or the widget unmounted) — not an error.
        if (controller.signal.aborted) return;
        appendMessage(convId, {
          id: newId("msg"),
          role: "assistant",
          content: friendlyError(e),
          timestamp: Date.now(),
          error: true,
        });
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
        pendingRef.current = null;
        setPendingConvId(null);
      }
    },
    [apiKey, model, systemPrompt, maxTokens, appendMessage],
  );

  const sendMessage = useCallback(() => {
    const text = input.trim();
    const state = stateRef.current;
    if (!text || !apiKey || pendingRef.current || !state?.activeId) return;
    // Pin the target conversation now: switching chats while Claude replies
    // used to drop the answer into whichever chat was open at that moment.
    const convId = state.activeId;
    const conv = state.conversations.find((c) => c.id === convId);
    if (!conv) return;

    const userMsg: ChatMessage = { id: newId("msg"), role: "user", content: text, timestamp: Date.now() };
    const isFirst = !conv.messages.some((m) => m.role === "user");
    updateState((s) => ({
      ...s,
      conversations: s.conversations.map((c) =>
        c.id === convId
          ? {
              ...c,
              messages: [...c.messages, userMsg],
              updatedAt: Date.now(),
              ...(isFirst ? { title: titleFrom(text) } : {}),
            }
          : c,
      ),
    }));
    setInput("");
    void requestReply(convId, [...conv.messages, userMsg]);
  }, [input, apiKey, updateState, requestReply]);

  const retry = useCallback(
    (convId: string, errorMsgId: string) => {
      const conv = stateRef.current?.conversations.find((c) => c.id === convId);
      if (!conv || pendingRef.current) return;
      const remaining = conv.messages.filter((m) => m.id !== errorMsgId);
      updateState((s) => ({
        ...s,
        conversations: s.conversations.map((c) => (c.id === convId ? { ...c, messages: remaining } : c)),
      }));
      if (remaining.some((m) => m.role === "user" && !isErrorMessage(m))) void requestReply(convId, remaining);
    },
    [updateState, requestReply],
  );

  const copyMessage = useCallback((msg: ChatMessage) => {
    navigator.clipboard
      ?.writeText(msg.content)
      .then(() => {
        setCopiedId(msg.id);
        setTimeout(() => setCopiedId((id) => (id === msg.id ? null : id)), 1500);
      })
      .catch(() => {});
  }, []);

  // ─── Loading / locked / error ──────────────────────────

  if (!keyLoaded || loadStatus === "loading") {
    return (
      <div className="h-full flex items-center justify-center text-surface-500" role="status" aria-label="Loading chat">
        <Loader2 size={16} className="animate-spin" />
      </div>
    );
  }

  if (loadStatus === "locked") {
    return (
      <EmptyState
        icon={Lock}
        title="Chat history is locked"
        description="Reload the tab and unlock the vault to continue."
      />
    );
  }

  if (loadStatus === "error") {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-1.5 text-center px-4">
        <AlertTriangle size={20} className="text-danger-default" />
        <p className="text-sm font-medium text-surface-300">Couldn't read your chat history</p>
        <p className="text-xs text-surface-500">Try loading it again, or start over with an empty history.</p>
        <div className="flex gap-2 mt-1">
          <button
            onClick={() => setReloadNonce((n) => n + 1)}
            className="h-7 px-2 rounded-lg text-xs font-medium bg-surface-800 hover:bg-surface-700 text-surface-100 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
          >
            Try again
          </button>
          <button
            onClick={() => {
              const state = normalizeChatState(null);
              stateRef.current = state;
              dirtyRef.current = true;
              setChatState(state);
              setLoadStatus("ready");
              flush();
            }}
            className="h-7 px-2 rounded-lg text-xs font-medium text-surface-300 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
          >
            Start over
          </button>
        </div>
      </div>
    );
  }

  // ─── API key setup ─────────────────────────────────────

  if (!apiKey) {
    return (
      <form
        className="h-full flex flex-col items-center justify-center gap-3 px-4"
        onSubmit={(e) => {
          e.preventDefault();
          void saveKey();
        }}
      >
        <div className="w-10 h-10 rounded-full bg-accent-500/10 flex items-center justify-center mb-1">
          <Sparkles size={20} className="text-accent-400" />
        </div>
        <p className="text-sm text-surface-200 text-center font-medium">Connect to Claude</p>
        <p className="text-xs text-surface-400 text-center">
          Paste an Anthropic API key from console.anthropic.com to start chatting.
        </p>
        <input
          type="password"
          value={keyInput}
          onChange={(e) => setKeyInput(e.target.value)}
          placeholder="sk-ant-…"
          aria-label="Anthropic API key"
          autoComplete="off"
          spellCheck={false}
          className="w-full h-9 bg-surface-900 border border-surface-700 rounded-md px-3 text-sm text-surface-100 placeholder:text-surface-500 focus:outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30 transition-colors"
        />
        {keyInput.trim() && !keyInput.trim().startsWith("sk-ant-") && (
          <p className="text-xs text-warning-default -mt-1 self-start">Anthropic keys usually start with "sk-ant-".</p>
        )}
        {keyError && (
          <p role="alert" className="text-xs text-danger-default -mt-1 self-start">
            {keyError}
          </p>
        )}
        <button
          type="submit"
          disabled={!keyInput.trim() || savingKey}
          className="w-full h-9 px-4 bg-accent-500 text-white text-sm font-medium rounded-lg hover:bg-accent-400 active:bg-accent-600 transition-colors disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-900"
        >
          {savingKey ? "Saving…" : "Save key"}
        </button>
      </form>
    );
  }

  if (!chatState) return null;

  // ─── Main chat UI ──────────────────────────────────────

  const sortedConversations = [...chatState.conversations].sort((a, b) => b.updatedAt - a.updatedAt);
  const lastMessage = messages[messages.length - 1];

  return (
    <div className="h-full flex flex-col relative">
      {/* ── Top bar ── */}
      <div className="flex items-center gap-1 pb-2 mb-1 border-b border-surface-800/40 shrink-0">
        <button
          ref={historyBtnRef}
          onClick={() => {
            setShowHistory((v) => !v);
            setShowKeyEditor(false);
          }}
          aria-expanded={showHistory}
          aria-haspopup="listbox"
          title="Conversations"
          className={cn(
            "flex items-center gap-1.5 px-2 h-8 text-sm min-w-0 flex-1",
            iconButton,
            showHistory
              ? "bg-surface-800/60 text-surface-100"
              : "text-surface-300 hover:text-surface-100 hover:bg-surface-800/40",
          )}
        >
          <MessageSquare size={14} className="shrink-0" />
          <span className="truncate">{activeConversation?.title ?? "New chat"}</span>
          <ChevronDown size={14} className={cn("shrink-0 transition-transform ml-auto", showHistory && "rotate-180")} />
        </button>
        <button
          onClick={() => {
            setShowKeyEditor((v) => !v);
            setShowHistory(false);
            setKeyInput("");
            setKeyError(null);
          }}
          aria-label="API key settings"
          aria-expanded={showKeyEditor}
          title="API key settings"
          className={cn(
            "p-2",
            iconButton,
            showKeyEditor
              ? "bg-surface-800/60 text-surface-100"
              : "text-surface-400 hover:text-surface-100 hover:bg-surface-800/40",
          )}
        >
          <KeyRound size={14} />
        </button>
        <button
          onClick={newChat}
          aria-label="New chat"
          title="New chat"
          className={cn("p-2 text-surface-400 hover:text-surface-100 hover:bg-surface-800/40", iconButton)}
        >
          <Plus size={14} />
        </button>
      </div>

      {/* ── API key editor ── */}
      {showKeyEditor && (
        <form
          className="shrink-0 mb-2 p-2.5 bg-surface-850/80 border border-surface-700/50 rounded-lg"
          onSubmit={(e) => {
            e.preventDefault();
            void saveKey();
          }}
        >
          <label htmlFor={`chat-key-${config.instanceId}`} className="block text-xs font-medium text-surface-300 mb-1.5">
            Replace your Anthropic API key
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id={`chat-key-${config.instanceId}`}
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setShowKeyEditor(false);
              }}
              placeholder="sk-ant-…"
              autoComplete="off"
              spellCheck={false}
              className="flex-1 min-w-0 h-8 bg-surface-900 border border-surface-700 rounded-md px-2.5 text-sm text-surface-100 placeholder:text-surface-500 focus:outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30"
            />
            <button
              type="submit"
              disabled={!keyInput.trim() || savingKey}
              aria-label="Save key"
              title="Save key"
              className={cn(
                "p-2 bg-accent-500/20 text-accent-400 hover:bg-accent-500/30 disabled:opacity-50 disabled:cursor-not-allowed",
                iconButton,
              )}
            >
              <Check size={14} />
            </button>
          </div>
          {keyError ? (
            <p role="alert" className="text-xs text-danger-default mt-1.5">
              {keyError}
            </p>
          ) : (
            <p className="text-xs text-surface-500 mt-1.5 font-mono">
              Current: {apiKey.slice(0, 10)}•••{apiKey.slice(-4)}
            </p>
          )}
        </form>
      )}

      {/* ── History panel ── */}
      {showHistory && (
        <div
          ref={historyRef}
          role="listbox"
          aria-label="Conversations"
          className="absolute top-11 left-0 right-0 z-20 bg-surface-850/95 backdrop-blur-md border border-surface-700/50 rounded-lg shadow-md shadow-black/30 max-h-[60%] overflow-auto p-1"
        >
          {sortedConversations.map((conv) => {
            const active = conv.id === chatState.activeId;
            const count = conv.messages.filter((m) => !isErrorMessage(m)).length;
            return (
              <div
                key={conv.id}
                role="option"
                aria-selected={active}
                tabIndex={0}
                className={cn(
                  "group/conv flex items-center gap-2 px-2.5 py-2 rounded-md cursor-pointer transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                  active
                    ? "bg-surface-800/70 text-surface-100"
                    : "text-surface-300 hover:text-surface-100 hover:bg-surface-800/40",
                )}
                onClick={() => switchConversation(conv.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    switchConversation(conv.id);
                  }
                }}
              >
                <MessageSquare size={14} className="shrink-0 text-surface-500" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm truncate">{conv.title}</p>
                  <p className="text-xs text-surface-500 tabular-nums">
                    {count} message{count !== 1 ? "s" : ""} · {formatTime(conv.updatedAt)}
                    {conv.id === pendingConvId && " · replying…"}
                  </p>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setConfirmDeleteId(conv.id);
                  }}
                  onKeyDown={(e) => e.stopPropagation()}
                  aria-label={`Delete "${conv.title}"`}
                  title="Delete conversation"
                  className={cn(
                    "p-1.5 text-surface-500 hover:text-danger-default hover:bg-danger-muted",
                    "opacity-0 group-hover/conv:opacity-100 focus-visible:opacity-100",
                    iconButton,
                    "rounded-md",
                  )}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Messages ── */}
      <div ref={scrollRef} className="flex-1 overflow-auto min-h-0 -mx-1 px-1">
        {messages.length === 0 && !isWaitingHere ? (
          <div className="h-full flex flex-col items-center justify-center gap-1.5 text-center px-2">
            <div className="w-9 h-9 rounded-full bg-accent-500/10 flex items-center justify-center mb-1">
              <Sparkles size={16} className="text-accent-400" />
            </div>
            <p className="text-sm font-medium text-surface-300 max-w-[240px]">{welcomeMessage}</p>
            <p className="text-xs text-surface-500">Enter to send · Shift+Enter for a new line</p>
          </div>
        ) : (
          <div className="space-y-3 py-1" aria-live="polite" aria-relevant="additions">
            {messages.map((msg) => {
              const failed = isErrorMessage(msg);
              return (
                <div key={msg.id} className="group/msg flex gap-2 items-start">
                  {/* Avatar */}
                  <div
                    className={cn(
                      "w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5",
                      msg.role === "user" ? "bg-accent-500/15" : failed ? "bg-danger-muted" : "bg-surface-800",
                    )}
                    aria-hidden
                  >
                    {msg.role === "user" ? (
                      <User size={12} className="text-accent-400" />
                    ) : failed ? (
                      <AlertTriangle size={12} className="text-danger-default" />
                    ) : (
                      <Bot size={12} className="text-surface-400" />
                    )}
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-2 mb-0.5">
                      <span
                        className={cn(
                          "text-sm font-medium",
                          msg.role === "user" ? "text-accent-400" : "text-surface-300",
                        )}
                      >
                        {msg.role === "user" ? "You" : "Claude"}
                      </span>
                      <span className="text-xs text-surface-500 tabular-nums">{formatTime(msg.timestamp)}</span>
                      {msg.role === "assistant" && !failed && (
                        <button
                          onClick={() => copyMessage(msg)}
                          aria-label="Copy reply"
                          title="Copy reply"
                          className={cn(
                            "ml-auto p-1 rounded-md text-surface-500 hover:text-surface-100 hover:bg-surface-800",
                            "opacity-0 group-hover/msg:opacity-100 focus-visible:opacity-100",
                            iconButton,
                          )}
                        >
                          {copiedId === msg.id ? <Check size={12} /> : <Copy size={12} />}
                        </button>
                      )}
                    </div>
                    {failed ? (
                      <div role="alert" className="rounded-md bg-danger-muted ring-1 ring-danger-subtle px-2.5 py-2">
                        <p className="text-sm text-surface-200 break-words">
                          {msg.content.replace(/^Error: /, "")}
                        </p>
                        {msg === lastMessage && (
                          <button
                            onClick={() => retry(activeConversation!.id, msg.id)}
                            disabled={busy}
                            className="mt-1.5 inline-flex items-center gap-1 h-7 px-2 rounded-lg text-xs font-medium bg-surface-800 hover:bg-surface-700 text-surface-100 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
                          >
                            <RotateCcw size={12} />
                            Retry
                          </button>
                        )}
                      </div>
                    ) : msg.role === "assistant" ? (
                      <div className="text-surface-300 break-words [&>:first-child]:mt-0">
                        {renderMarkdown(msg.content)}
                      </div>
                    ) : (
                      <p className="text-sm text-surface-100 leading-relaxed whitespace-pre-wrap break-words">
                        {msg.content}
                      </p>
                    )}
                    {msg.tokens && (
                      <p className="text-xs text-surface-500 mt-1 tabular-nums">
                        {(msg.tokens.input + msg.tokens.output).toLocaleString()} tokens
                      </p>
                    )}
                  </div>
                </div>
              );
            })}

            {isWaitingHere && (
              <div className="flex gap-2 items-center" role="status">
                <div className="w-6 h-6 rounded-full bg-surface-800 flex items-center justify-center shrink-0" aria-hidden>
                  <Bot size={12} className="text-surface-400" />
                </div>
                <span className="flex items-center gap-1.5 text-sm text-surface-400">
                  <Loader2 size={14} className="animate-spin" />
                  Claude is thinking…
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Input ── */}
      <div className="shrink-0 pt-2 mt-1 border-t border-surface-800/40">
        {saveError && (
          <p role="alert" className="flex items-center gap-1.5 text-xs text-danger-default mb-1.5">
            <AlertTriangle size={12} className="shrink-0" />
            {saveError}
          </p>
        )}
        <div className="flex items-stretch gap-1.5">
          {/* Model selector */}
          <div className="relative shrink-0 flex">
            <button
              ref={modelBtnRef}
              onClick={() => setShowModelPicker((v) => !v)}
              aria-haspopup="listbox"
              aria-expanded={showModelPicker}
              aria-label={`Model: ${modelLabel}`}
              title="Change model"
              className="flex items-center gap-1 text-xs font-medium text-surface-400 hover:text-surface-100 transition-colors cursor-pointer px-2 rounded-lg border border-surface-700/50 hover:border-surface-600/50 hover:bg-surface-800/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
            >
              <span>{modelLabel}</span>
              <ChevronDown size={12} className={cn("transition-transform", showModelPicker && "rotate-180")} />
            </button>
            {showModelPicker &&
              pickerPos &&
              createPortal(
                <div
                  ref={modelPickerRef}
                  role="listbox"
                  aria-label="Model"
                  className="fixed z-[200] bg-surface-850/95 backdrop-blur-md border border-surface-700/50 rounded-lg shadow-md shadow-black/30 p-1 min-w-[180px]"
                  style={{ top: pickerPos.top - 4, left: pickerPos.left, transform: "translateY(-100%)" }}
                >
                  {MODELS.map((m) => (
                    <button
                      key={m.id}
                      role="option"
                      aria-selected={m.id === model}
                      onClick={() => changeModel(m.id)}
                      className={cn(
                        "w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-md text-left transition-colors cursor-pointer",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                        m.id === model
                          ? "bg-accent-500/10 text-accent-400"
                          : "text-surface-300 hover:text-surface-100 hover:bg-surface-800/50",
                      )}
                    >
                      <div>
                        <p className="text-sm font-medium">{m.label}</p>
                        <p className="text-xs text-surface-500">{m.description}</p>
                      </div>
                      {m.id === model && <Check size={14} className="shrink-0" />}
                    </button>
                  ))}
                </div>,
                document.body,
              )}
          </div>

          {/* Input box */}
          <div className="flex-1 min-w-0 flex items-end gap-1.5 bg-surface-850 border border-surface-700/50 rounded-lg pl-3 pr-1.5 py-1.5 focus-within:border-accent-500/60 focus-within:ring-2 focus-within:ring-accent-500/20 transition-colors">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                // isComposing: don't send while an IME (Japanese, Chinese…) is mid-word.
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              // Stays editable while Claude replies so the next message can be drafted.
              placeholder={busy ? "Claude is replying…" : "Message Claude"}
              aria-label="Message Claude"
              rows={1}
              className="flex-1 min-w-0 bg-transparent text-sm text-surface-100 placeholder:text-surface-500 focus:outline-none resize-none leading-relaxed py-0.5 min-h-[24px] max-h-[120px]"
            />
            {isWaitingHere ? (
              <button
                onClick={() => abortRef.current?.abort()}
                aria-label="Stop reply"
                title="Stop reply"
                className={cn("p-1.5 text-surface-300 hover:text-surface-100 hover:bg-surface-800", iconButton)}
              >
                <Square size={16} fill="currentColor" />
              </button>
            ) : (
              <button
                onClick={sendMessage}
                disabled={busy || !input.trim()}
                aria-label="Send message"
                title="Send (Enter)"
                className={cn(
                  "p-1.5 disabled:cursor-not-allowed",
                  iconButton,
                  input.trim() && !busy
                    ? "text-accent-400 hover:bg-accent-500/15"
                    : "text-surface-500",
                )}
              >
                <Send size={16} />
              </button>
            )}
          </div>
        </div>
      </div>

      {confirmDeleteId &&
        createPortal(
          <ConfirmDialog
            title="Delete conversation?"
            message="This conversation and all its messages will be permanently deleted."
            confirmLabel="Delete"
            onConfirm={() => {
              deleteConversation(confirmDeleteId);
              setConfirmDeleteId(null);
            }}
            onCancel={() => setConfirmDeleteId(null)}
          />,
          document.body,
        )}
    </div>
  );
}
