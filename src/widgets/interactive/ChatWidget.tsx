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
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetConfig } from "@/core/types/widget.js";
import { getApiKey } from "@/core/auth/api-key-store.js";
import { ClaudeConnector } from "@/connectors/claude/claude-connector.js";
import { useWidgetStore } from "@/stores/widget-store.js";

// ─── Types ───────────────────────────────────────────────

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  tokens?: { input: number; output: number };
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

// ─── Storage ─────────────────────────────────────────────

const CHAT_PREFIX = "widget-chat:";
const claude = new ClaudeConnector();

const MODELS = [
  { id: "claude-haiku-4-5-20251001", label: "Haiku 4.5", description: "Fastest" },
  { id: "claude-sonnet-4-6", label: "Sonnet 4.6", description: "Fast & smart" },
  { id: "claude-opus-4-6", label: "Opus 4.6", description: "Most capable" },
] as const;

function getStorage() {
  if (typeof chrome !== "undefined" && chrome.storage) return chrome.storage.local;
  return null;
}

async function loadChatState(instanceId: string): Promise<ChatState> {
  const key = CHAT_PREFIX + instanceId;
  const storage = getStorage();
  if (storage) {
    const result = await storage.get(key);
    const raw = result[key];
    if (!raw) return { conversations: [], activeId: null };

    // Encrypted value — decrypt first
    if (typeof raw === "object" && raw !== null && (raw as any).__encrypted) {
      const { decryptValue } = await import("@/core/crypto/vault.js");
      const plaintext = await decryptValue(raw);
      if (!plaintext) return { conversations: [], activeId: null };
      try { return JSON.parse(plaintext) as ChatState; } catch { return { conversations: [], activeId: null }; }
    }

    return raw as ChatState;
  }
  const local = localStorage.getItem(key);
  return local ? JSON.parse(local) : { conversations: [], activeId: null };
}

async function saveChatState(instanceId: string, state: ChatState): Promise<void> {
  const key = CHAT_PREFIX + instanceId;
  const storage = getStorage();
  if (storage) {
    const { encryptValue } = await import("@/core/crypto/vault.js");
    const value = await encryptValue(JSON.stringify(state));
    await storage.set({ [key]: value });
  } else {
    localStorage.setItem(key, JSON.stringify(state));
  }
}

function makeConversation(): Conversation {
  const now = Date.now();
  return {
    id: `conv-${now}-${Math.random().toString(36).slice(2, 6)}`,
    title: "New chat",
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
}

// ─── Markdown rendering ──────────────────────────────────

function formatInline(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-surface-100">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={i}
          className="bg-surface-800/80 px-1 py-0.5 rounded text-[0.85em] text-accent-400 font-mono"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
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
        <ul
          key={`ul-${elements.length}`}
          className="list-disc list-outside pl-4 space-y-0.5 my-1"
        >
          {listItems.map((item, i) => (
            <li key={i} className="text-surface-300 text-[15px] leading-relaxed">
              {formatInline(item)}
            </li>
          ))}
        </ul>,
      );
      listItems = [];
    }
    if (orderedItems.length > 0) {
      elements.push(
        <ol
          key={`ol-${elements.length}`}
          className="list-decimal list-outside pl-4 space-y-0.5 my-1"
        >
          {orderedItems.map((item, i) => (
            <li key={i} className="text-surface-300 text-[15px] leading-relaxed">
              {formatInline(item)}
            </li>
          ))}
        </ol>,
      );
      orderedItems = [];
    }
  };

  for (const line of lines) {
    if (line.startsWith("```")) {
      if (inCodeBlock) {
        elements.push(
          <pre
            key={`code-${elements.length}`}
            className="bg-surface-950/60 rounded-lg p-3 text-[14px] text-surface-300 overflow-x-auto my-1.5 font-mono border border-surface-800/50"
          >
            {codeLang && (
              <div className="text-[12px] text-surface-600 mb-1.5 uppercase tracking-wider">
                {codeLang}
              </div>
            )}
            <code>{codeContent}</code>
          </pre>,
        );
        codeContent = "";
        codeLang = "";
        inCodeBlock = false;
      } else {
        flushList();
        codeLang = line.slice(3).trim();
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
        <h3 key={elements.length} className="text-[17px] font-semibold text-surface-100 mt-2 mb-0.5">
          {formatInline(line.slice(2))}
        </h3>,
      );
    } else if (line.startsWith("## ")) {
      flushList();
      elements.push(
        <h4 key={elements.length} className="text-[16px] font-semibold text-surface-100 mt-1.5 mb-0.5">
          {formatInline(line.slice(3))}
        </h4>,
      );
    } else if (line.startsWith("### ")) {
      flushList();
      elements.push(
        <h5 key={elements.length} className="text-[15px] font-medium text-surface-200 mt-1 mb-0.5">
          {formatInline(line.slice(4))}
        </h5>,
      );
    } else if (line.match(/^[-*] /)) {
      if (orderedItems.length > 0) flushList();
      listItems.push(line.slice(2));
    } else if (line.match(/^\d+\. /)) {
      if (listItems.length > 0) flushList();
      orderedItems.push(line.replace(/^\d+\. /, ""));
    } else if (line.trim() === "") {
      flushList();
    } else {
      flushList();
      elements.push(
        <p key={elements.length} className="text-[15px] leading-relaxed my-0.5">
          {formatInline(line)}
        </p>,
      );
    }
  }
  flushList();

  return <>{elements}</>;
}

// ─── Time formatting ─────────────────────────────────────

function formatTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMins = Math.floor(diffMs / 60000);

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;

  const isToday =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();

  if (isToday) {
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday =
    d.getDate() === yesterday.getDate() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getFullYear() === yesterday.getFullYear();

  if (isYesterday) return "Yesterday";

  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

// ─── Component ───────────────────────────────────────────

export function ChatWidget({ config }: { config: WidgetConfig }) {
  const [chatState, setChatState] = useState<ChatState | null>(null);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [apiKey, setApiKeyState] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [keyInput, setKeyInput] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [showKeyEditor, setShowKeyEditor] = useState(false);
  const [showModelPicker, setShowModelPicker] = useState(false);
  const modelPickerRef = useRef<HTMLDivElement>(null);
  const modelBtnRef = useRef<HTMLButtonElement>(null);
  const [pickerPos, setPickerPos] = useState<{ top: number; left: number } | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const updateWidget = useWidgetStore((s) => s.updateWidget);

  const model =
    (config.displayOptions.model as string) ?? "claude-haiku-4-5-20251001";
  const systemPrompt =
    (config.displayOptions.systemPrompt as string) ??
    "You are a helpful assistant on the user's browser new tab page. Be concise.";
  const maxTokens = (config.displayOptions.maxTokens as number) ?? 1024;
  const welcomeMessage =
    (config.displayOptions.welcomeMessage as string) || "Ask Claude anything...";

  // Load API key + chat state
  useEffect(() => {
    getApiKey("claude").then(setApiKeyState);
    loadChatState(config.instanceId).then((state) => {
      if (state.conversations.length === 0) {
        const conv = makeConversation();
        state.conversations.push(conv);
        state.activeId = conv.id;
      } else if (!state.activeId) {
        state.activeId = state.conversations[0]!.id;
      }
      setChatState(state);
    });
  }, [config.instanceId]);

  // Persist chat state (debounced)
  const persistState = useCallback(
    (state: ChatState) => {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        saveChatState(config.instanceId, state);
      }, 300);
    },
    [config.instanceId],
  );

  useEffect(() => () => clearTimeout(saveTimerRef.current), []);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatState?.activeId, chatState?.conversations]);

  // Auto-resize textarea
  const resizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 120) + "px";
  }, []);

  useEffect(resizeTextarea, [input, resizeTextarea]);

  // Close model picker on outside click
  useEffect(() => {
    if (!showModelPicker) return;
    const handler = (e: MouseEvent) => {
      if (
        modelPickerRef.current && !modelPickerRef.current.contains(e.target as Node) &&
        modelBtnRef.current && !modelBtnRef.current.contains(e.target as Node)
      ) {
        setShowModelPicker(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showModelPicker]);

  // Position the portaled picker above the button
  useLayoutEffect(() => {
    if (!showModelPicker || !modelBtnRef.current) return;
    const rect = modelBtnRef.current.getBoundingClientRect();
    setPickerPos({
      top: rect.top,
      left: rect.left + rect.width / 2,
    });
  }, [showModelPicker]);

  const modelLabel = MODELS.find((m) => m.id === model)?.label ?? model;

  const changeModel = useCallback(
    (modelId: string) => {
      updateWidget(config.instanceId, {
        displayOptions: { ...config.displayOptions, model: modelId },
      });
      setShowModelPicker(false);
    },
    [updateWidget, config.instanceId, config.displayOptions],
  );

  const activeConversation = useMemo(
    () => chatState?.conversations.find((c) => c.id === chatState.activeId) ?? null,
    [chatState],
  );

  const messages = activeConversation?.messages ?? [];

  const updateState = useCallback(
    (updater: (state: ChatState) => ChatState) => {
      setChatState((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        persistState(next);
        return next;
      });
    },
    [persistState],
  );

  const newChat = useCallback(() => {
    const conv = makeConversation();
    updateState((s) => ({
      conversations: [conv, ...s.conversations],
      activeId: conv.id,
    }));
    setShowHistory(false);
    setInput("");
  }, [updateState]);

  const switchConversation = useCallback(
    (id: string) => {
      updateState((s) => ({ ...s, activeId: id }));
      setShowHistory(false);
    },
    [updateState],
  );

  const deleteConversation = useCallback(
    (id: string) => {
      updateState((s) => {
        const filtered = s.conversations.filter((c) => c.id !== id);
        let activeId = s.activeId;
        if (activeId === id) {
          if (filtered.length === 0) {
            const conv = makeConversation();
            filtered.push(conv);
            activeId = conv.id;
          } else {
            activeId = filtered[0]!.id;
          }
        }
        return { conversations: filtered, activeId };
      });
    },
    [updateState],
  );

  const saveKey = async () => {
    if (!keyInput.trim()) return;
    const { setApiKey } = await import("@/core/auth/api-key-store.js");
    await setApiKey("claude", keyInput.trim());
    setApiKeyState(keyInput.trim());
    setKeyInput("");
    setShowKeyEditor(false);
  };

  const sendMessage = useCallback(async () => {
    if (!input.trim() || !apiKey || isLoading || !chatState?.activeId) return;

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      role: "user",
      content: input.trim(),
      timestamp: Date.now(),
    };

    const isFirstMessage = messages.length === 0;
    const title = isFirstMessage
      ? userMsg.content.slice(0, 50) + (userMsg.content.length > 50 ? "..." : "")
      : undefined;

    updateState((s) => ({
      ...s,
      conversations: s.conversations.map((c) =>
        c.id === s.activeId
          ? {
              ...c,
              messages: [...c.messages, userMsg],
              updatedAt: Date.now(),
              ...(title ? { title } : {}),
            }
          : c,
      ),
    }));

    setInput("");
    setIsLoading(true);

    try {
      const allMessages = [...messages, userMsg].map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const result = await claude.sendChat(apiKey, allMessages, {
        model,
        systemPrompt,
        maxTokens,
        tools: [{ type: "web_search_20260209", name: "web_search", allowed_callers: ["direct"] }],
      });

      const assistantMsg: ChatMessage = {
        id: `msg-${Date.now()}`,
        role: "assistant",
        content: result.text,
        timestamp: Date.now(),
        tokens: { input: result.inputTokens, output: result.outputTokens },
      };

      updateState((s) => ({
        ...s,
        conversations: s.conversations.map((c) =>
          c.id === s.activeId
            ? { ...c, messages: [...c.messages, assistantMsg], updatedAt: Date.now() }
            : c,
        ),
      }));
    } catch (e) {
      const errorMsg: ChatMessage = {
        id: `msg-${Date.now()}`,
        role: "assistant",
        content: `Error: ${e instanceof Error ? e.message : "Unknown error"}`,
        timestamp: Date.now(),
      };

      updateState((s) => ({
        ...s,
        conversations: s.conversations.map((c) =>
          c.id === s.activeId
            ? { ...c, messages: [...c.messages, errorMsg], updatedAt: Date.now() }
            : c,
        ),
      }));
    } finally {
      setIsLoading(false);
      setTimeout(() => textareaRef.current?.focus(), 0);
    }
  }, [input, apiKey, isLoading, chatState?.activeId, messages, model, systemPrompt, maxTokens, updateState]);

  // ─── API key setup ─────────────────────────────────────

  if (!apiKey) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 px-4">
        <div className="w-10 h-10 rounded-full bg-accent-500/10 flex items-center justify-center mb-1">
          <Sparkles size={20} className="text-accent-400" />
        </div>
        <p className="text-sm text-surface-300 text-center font-medium">
          Connect to Claude
        </p>
        <p className="text-xs text-surface-500 text-center">
          Enter your Anthropic API key to start chatting
        </p>
        <input
          type="password"
          value={keyInput}
          onChange={(e) => setKeyInput(e.target.value)}
          placeholder="sk-ant-..."
          className="w-full bg-surface-850 border border-surface-700/50 rounded-lg px-3 py-2 text-sm text-surface-200 placeholder:text-surface-600 focus:outline-none focus:border-accent-500/50"
          onKeyDown={(e) => e.key === "Enter" && saveKey()}
        />
        <button
          onClick={saveKey}
          disabled={!keyInput.trim()}
          className="w-full px-4 py-2 bg-accent-500 text-white text-sm rounded-lg hover:bg-accent-600 transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-default"
        >
          Save Key
        </button>
      </div>
    );
  }

  if (!chatState) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-sm">
        <Loader2 size={16} className="animate-spin" />
      </div>
    );
  }

  // ─── Main chat UI ──────────────────────────────────────

  const sortedConversations = [...chatState.conversations].sort(
    (a, b) => b.updatedAt - a.updatedAt,
  );

  return (
    <div className="h-full flex flex-col relative">
      {/* ── Top bar ── */}
      <div className="flex items-center gap-1.5 pb-2 mb-1 border-b border-surface-800/40 shrink-0">
        <button
          onClick={() => setShowHistory(!showHistory)}
          className={cn(
            "flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs transition-colors cursor-pointer min-w-0 flex-1",
            showHistory
              ? "bg-surface-800/60 text-surface-200"
              : "text-surface-400 hover:text-surface-200 hover:bg-surface-800/40",
          )}
        >
          <MessageSquare size={12} className="shrink-0" />
          <span className="truncate">{activeConversation?.title ?? "New chat"}</span>
          <ChevronDown
            size={10}
            className={cn(
              "shrink-0 transition-transform ml-auto",
              showHistory && "rotate-180",
            )}
          />
        </button>
        <button
          onClick={() => { setShowKeyEditor((v) => !v); setShowHistory(false); setKeyInput(""); }}
          className={cn(
            "p-1.5 rounded-lg transition-colors cursor-pointer shrink-0",
            showKeyEditor
              ? "bg-surface-800/60 text-surface-200"
              : "text-surface-500 hover:text-surface-200 hover:bg-surface-800/40",
          )}
          title="API key settings"
        >
          <KeyRound size={13} />
        </button>
        <button
          onClick={newChat}
          className="p-1.5 rounded-lg text-surface-500 hover:text-surface-200 hover:bg-surface-800/40 transition-colors cursor-pointer shrink-0"
          title="New chat"
        >
          <Plus size={13} />
        </button>
      </div>

      {/* ── API key editor ── */}
      {showKeyEditor && (
        <div className="shrink-0 mb-2 p-2.5 bg-surface-850/80 border border-surface-700/50 rounded-xl">
          <p className="text-[11px] text-surface-400 mb-2">
            {apiKey ? "Update or replace your API key" : "Enter your Anthropic API key"}
          </p>
          <div className="flex items-center gap-1.5">
            <input
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder={apiKey ? "sk-ant-•••••••" : "sk-ant-..."}
              className="flex-1 bg-surface-900/80 border border-surface-700/50 rounded-lg px-2.5 py-1.5 text-xs text-surface-200 placeholder:text-surface-600 focus:outline-none focus:border-accent-500/50"
              onKeyDown={(e) => e.key === "Enter" && saveKey()}
            />
            <button
              onClick={saveKey}
              disabled={!keyInput.trim()}
              className="p-1.5 rounded-lg bg-accent-500/20 text-accent-400 hover:bg-accent-500/30 transition-colors disabled:opacity-30 cursor-pointer disabled:cursor-default shrink-0"
              title="Save key"
            >
              <Check size={13} />
            </button>
          </div>
          {apiKey && (
            <p className="text-[10px] text-surface-600 mt-1.5">
              Current key: {apiKey.slice(0, 10)}•••{apiKey.slice(-4)}
            </p>
          )}
        </div>
      )}

      {/* ── History panel ── */}
      {showHistory && (
        <div className="absolute top-10 left-0 right-0 z-20 bg-surface-900/98 backdrop-blur-md border border-surface-800/50 rounded-xl shadow-2xl max-h-[60%] overflow-auto">
          <div className="p-1.5">
            {sortedConversations.length === 0 ? (
              <p className="text-xs text-surface-600 text-center py-4">
                No conversations yet
              </p>
            ) : (
              sortedConversations.map((conv) => (
                <div
                  key={conv.id}
                  className={cn(
                    "group/conv flex items-center gap-2 px-2.5 py-2 rounded-lg cursor-pointer transition-colors",
                    conv.id === chatState.activeId
                      ? "bg-surface-800/60 text-surface-200"
                      : "text-surface-400 hover:text-surface-200 hover:bg-surface-800/40",
                  )}
                  onClick={() => switchConversation(conv.id)}
                >
                  <MessageSquare size={12} className="shrink-0 opacity-50" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs truncate">{conv.title}</p>
                    <p className="text-[10px] text-surface-600">
                      {conv.messages.length} message{conv.messages.length !== 1 ? "s" : ""}{" "}
                      · {formatTime(conv.updatedAt)}
                    </p>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmDeleteId(conv.id);
                    }}
                    className="p-1 rounded text-surface-600 hover:text-red-400 opacity-0 group-hover/conv:opacity-100 transition-all cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ── Messages ── */}
      <div className="flex-1 overflow-auto min-h-0 -mx-1 px-1">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center gap-2">
            <div className="w-9 h-9 rounded-full bg-accent-500/10 flex items-center justify-center">
              <Sparkles size={16} className="text-accent-400" />
            </div>
            <p className="text-xs text-surface-500 text-center max-w-[200px]">
              {welcomeMessage}
            </p>
          </div>
        ) : (
          <div className="space-y-3 py-1">
            {messages.map((msg) => (
              <div key={msg.id} className="flex gap-2 items-start">
                {/* Avatar */}
                <div
                  className={cn(
                    "w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5",
                    msg.role === "user"
                      ? "bg-accent-500/15"
                      : "bg-surface-800",
                  )}
                >
                  {msg.role === "user" ? (
                    <User size={12} className="text-accent-400" />
                  ) : (
                    <Bot size={12} className="text-surface-400" />
                  )}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2 mb-0.5">
                    <span
                      className={cn(
                        "text-[13px] font-medium",
                        msg.role === "user" ? "text-accent-400" : "text-surface-400",
                      )}
                    >
                      {msg.role === "user" ? "You" : "Claude"}
                    </span>
                    <span className="text-[12px] text-surface-600">
                      {formatTime(msg.timestamp)}
                    </span>
                  </div>
                  {msg.role === "assistant" ? (
                    <div className="text-surface-300 [&>:first-child]:mt-0">
                      {renderMarkdown(msg.content)}
                    </div>
                  ) : (
                    <p className="text-[15px] text-surface-200 leading-relaxed whitespace-pre-wrap break-words">
                      {msg.content}
                    </p>
                  )}
                  {msg.tokens && (
                    <p className="text-[12px] text-surface-700 mt-1">
                      {msg.tokens.input + msg.tokens.output} tokens
                    </p>
                  )}
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex gap-2 items-start">
                <div className="w-6 h-6 rounded-full bg-surface-800 flex items-center justify-center shrink-0 mt-0.5">
                  <Bot size={12} className="text-surface-400" />
                </div>
                <div className="flex items-center gap-1.5 py-1">
                  <div className="flex gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-surface-500 animate-bounce [animation-delay:0ms]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-surface-500 animate-bounce [animation-delay:150ms]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-surface-500 animate-bounce [animation-delay:300ms]" />
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* ── Input ── */}
      <div className="shrink-0 pt-2 mt-1 border-t border-surface-800/40">
        <div className="flex items-stretch gap-1.5">
          {/* Model selector */}
          <div className="relative shrink-0 flex">
            <button
              ref={modelBtnRef}
              onClick={() => setShowModelPicker((v) => !v)}
              className="flex items-center gap-1 text-[11px] text-surface-500 hover:text-surface-300 transition-colors cursor-pointer px-2 rounded-lg border border-surface-700/50 hover:border-surface-600/50 hover:bg-surface-800/40"
              title={modelLabel}
            >
              <span>{modelLabel}</span>
              <ChevronDown
                size={10}
                className={cn("transition-transform", showModelPicker && "rotate-180")}
              />
            </button>
            {showModelPicker && pickerPos && createPortal(
              <div
                ref={modelPickerRef}
                className="fixed z-[200] bg-surface-900/98 backdrop-blur-md border border-surface-700/50 rounded-xl shadow-2xl p-1 min-w-[180px]"
                style={{
                  top: pickerPos.top - 4,
                  left: pickerPos.left,
                  transform: "translate(0%, -100%)",
                }}
              >
                {MODELS.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => changeModel(m.id)}
                    className={cn(
                      "w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer",
                      m.id === model
                        ? "bg-accent-500/10 text-accent-400"
                        : "text-surface-300 hover:text-surface-100 hover:bg-surface-800/50",
                    )}
                  >
                    <div>
                      <p className="text-xs font-medium">{m.label}</p>
                      <p className="text-[10px] text-surface-600">{m.description}</p>
                    </div>
                    {m.id === model && (
                      <div className="w-1.5 h-1.5 rounded-full bg-accent-500 shrink-0" />
                    )}
                  </button>
                ))}
              </div>,
              document.body,
            )}
          </div>

          {/* Input box */}
          <div className="flex-1 flex items-end gap-1.5 bg-surface-850 border border-surface-700/50 rounded-xl px-3 py-2 focus-within:border-accent-500/40 transition-colors">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder="Message Claude..."
              rows={1}
              className="flex-1 bg-transparent text-sm text-surface-200 placeholder:text-surface-600 focus:outline-none resize-none leading-relaxed min-h-[20px] max-h-[120px]"
              disabled={isLoading}
            />
            <button
              onClick={sendMessage}
              disabled={isLoading || !input.trim()}
              className={cn(
                "p-1 rounded-lg transition-colors shrink-0 cursor-pointer",
                input.trim()
                  ? "text-accent-400 hover:bg-accent-500/15"
                  : "text-surface-600 cursor-default",
              )}
            >
              <Send size={14} />
            </button>
          </div>
        </div>
        {messages.length > 0 && (
          <p className="text-[10px] text-surface-700 text-center mt-1">
            {messages.length} message{messages.length !== 1 ? "s" : ""}
          </p>
        )}
      </div>
      {confirmDeleteId && createPortal(
        <ConfirmDialog
          title="Delete conversation?"
          message="This conversation and all its messages will be permanently deleted."
          confirmLabel="Delete"
          onConfirm={() => { deleteConversation(confirmDeleteId); setConfirmDeleteId(null); }}
          onCancel={() => setConfirmDeleteId(null)}
        />,
        document.body,
      )}
    </div>
  );
}
