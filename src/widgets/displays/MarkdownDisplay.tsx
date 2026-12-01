import { FileText } from "lucide-react";
import { cn } from "@/lib/cn.js";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import { EmptyState } from "./EmptyState.js";

const FONT_MAP: Record<string, string> = {
  sans: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  serif: "Georgia, 'Times New Roman', Times, serif",
  mono: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  cursive: "'Segoe Script', 'Brush Script MT', cursive",
};

const SIZE_MAP: Record<string, string> = {
  xs: "text-xs",
  sm: "text-sm",
  base: "text-base",
  lg: "text-lg",
  xl: "text-xl",
  "2xl": "text-2xl",
};

const ALIGN_MAP: Record<string, string> = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
};

/**
 * Per-element text colors. When the user picks a custom text color these are
 * all dropped so the color actually reaches the text — previously every
 * <p>/<li>/<h*> carried its own surface class and the option did nothing.
 */
interface Tone {
  heading: string;
  body: string;
  strong: string;
  muted: string;
}
const THEME_TONE: Tone = {
  heading: "text-surface-100",
  body: "text-surface-200",
  strong: "text-surface-100",
  muted: "text-surface-400",
};
const INHERIT_TONE: Tone = { heading: "", body: "", strong: "", muted: "opacity-75" };

export function MarkdownDisplay({ data, options }: WidgetRenderProps) {
  const contentField = (options.contentField as string) ?? "responseText";
  const content = data?.rows[0]?.[contentField];
  const text = content !== null && content !== undefined ? String(content) : (options.staticContent as string) ?? "";

  const fontFamily = FONT_MAP[(options.fontFamily as string) ?? "sans"] ?? FONT_MAP.sans;
  const fontSize = SIZE_MAP[(options.fontSize as string) ?? "sm"] ?? SIZE_MAP.sm;
  const textAlign = ALIGN_MAP[(options.textAlign as string) ?? "left"] ?? ALIGN_MAP.left;
  const textColor = (options.textColor as string) || undefined;
  const fontWeight = (options.fontWeight as string) ?? "normal";
  const italic = Boolean(options.italic);
  const lineHeight = (options.lineHeight as string) ?? "relaxed";

  if (!text.trim()) {
    return (
      <EmptyState
        icon={FileText}
        title="No content"
        hint="Link a data source or set static content in widget settings"
      />
    );
  }

  const tone = textColor ? INHERIT_TONE : THEME_TONE;

  return (
    <div className="h-full overflow-auto">
      <div
        className={cn(
          "max-w-none break-words",
          !textColor && "text-surface-200",
          fontSize,
          textAlign,
          italic && "italic",
          lineHeight === "tight" && "leading-tight",
          lineHeight === "normal" && "leading-normal",
          lineHeight === "relaxed" && "leading-relaxed",
          lineHeight === "loose" && "leading-loose",
        )}
        style={{
          fontFamily,
          color: textColor,
          fontWeight: fontWeight === "bold" ? 700 : fontWeight === "medium" ? 500 : fontWeight === "light" ? 300 : 400,
        }}
      >
        {renderSimpleMarkdown(text, tone)}
      </div>
    </div>
  );
}

// ─── Tiny markdown renderer ─────────────────────────────────
// Everything is emitted as React elements (never innerHTML), so arbitrary
// connector text cannot inject markup. Link hrefs are allow-listed to
// http(s)/mailto so `[x](javascript:…)` renders as plain text.

function renderSimpleMarkdown(text: string, tone: Tone) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];
  let listOrdered = false;
  let inCodeBlock = false;
  let codeContent = "";

  const flushList = () => {
    if (listItems.length === 0) return;
    const ListTag = listOrdered ? "ol" : "ul";
    elements.push(
      <ListTag
        key={`list-${elements.length}`}
        className={cn(listOrdered ? "list-decimal" : "list-disc", "pl-5 space-y-0.5 mb-2")}
      >
        {listItems.map((item, i) => (
          <li key={i} className={tone.body}>{formatInline(item, tone)}</li>
        ))}
      </ListTag>,
    );
    listItems = [];
  };

  const flushCode = () => {
    elements.push(
      <pre
        key={`code-${elements.length}`}
        className="bg-surface-800 rounded-lg p-2 text-xs font-mono text-surface-200 overflow-x-auto mb-2 whitespace-pre"
        style={{ fontStyle: "normal" }}
      >
        <code>{codeContent}</code>
      </pre>,
    );
    codeContent = "";
  };

  for (const line of lines) {
    if (line.trimStart().startsWith("```")) {
      if (inCodeBlock) {
        flushCode();
        inCodeBlock = false;
      } else {
        flushList();
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeContent += (codeContent ? "\n" : "") + line;
      continue;
    }

    const trimmed = line.trimStart();
    const bullet = /^[-*+] (.*)$/.exec(trimmed);
    const numbered = /^\d+[.)] (.*)$/.exec(trimmed);

    if (bullet || numbered) {
      const ordered = Boolean(numbered);
      if (listItems.length > 0 && ordered !== listOrdered) flushList();
      listOrdered = ordered;
      listItems.push((bullet ?? numbered)![1]!);
      continue;
    }

    flushList();
    const key = `b-${elements.length}`;
    const heading = /^(#{1,6}) (.*)$/.exec(trimmed);
    if (heading) {
      const level = heading[1]!.length;
      const body = formatInline(heading[2]!, tone);
      if (level === 1) elements.push(<h1 key={key} className={cn("text-lg font-semibold mb-1", tone.heading)}>{body}</h1>);
      else if (level === 2) elements.push(<h2 key={key} className={cn("text-base font-semibold mb-1", tone.heading)}>{body}</h2>);
      else elements.push(<h3 key={key} className={cn("text-sm font-semibold mb-1", tone.heading)}>{body}</h3>);
    } else if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      elements.push(<hr key={key} className="border-surface-800 my-2" />);
    } else if (trimmed.startsWith(">")) {
      elements.push(
        <blockquote key={key} className={cn("border-l-2 border-surface-700 pl-3 mb-1", tone.muted)}>
          {formatInline(trimmed.replace(/^>\s?/, ""), tone)}
        </blockquote>,
      );
    } else if (trimmed === "") {
      elements.push(<div key={key} className="h-2" />);
    } else {
      elements.push(<p key={key} className={cn("mb-1", tone.body)}>{formatInline(line, tone)}</p>);
    }
  }
  flushList();
  // An unterminated ``` block used to silently swallow the rest of the text.
  if (inCodeBlock && codeContent) flushCode();

  return <>{elements}</>;
}

function safeHref(url: string): string | null {
  const u = url.trim();
  return /^(https?:\/\/|mailto:)/i.test(u) ? u : null;
}

// `_italic_` only at word boundaries so snake_case identifiers survive.
const INLINE_RE =
  /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|\*[^*\s][^*]*\*|(?<!\w)_[^_\s][^_]*_(?!\w))/g;

function formatInline(text: string, tone: Tone): React.ReactNode {
  const parts = text.split(INLINE_RE);
  return parts.map((part, i) => {
    if (!part) return null;
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i} className={cn("font-semibold", tone.strong)}>{part.slice(2, -2)}</strong>;
    }
    if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={i} className="bg-surface-800 px-1 rounded-md font-mono text-accent-400">
          {part.slice(1, -1)}
        </code>
      );
    }
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const href = safeHref(link[2]!);
      if (!href) return link[1];
      return (
        <a
          key={i}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent-400 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40 rounded-md"
        >
          {link[1]}
        </a>
      );
    }
    if (part.length > 2 && ((part.startsWith("*") && part.endsWith("*")) || (part.startsWith("_") && part.endsWith("_")))) {
      return <em key={i}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}
