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

  if (!text) {
    return (
      <EmptyState
        icon={FileText}
        title="No content"
        hint="Link a data source or set static content in widget settings"
      />
    );
  }

  return (
    <div className="h-full overflow-auto">
      <div
        className={cn(
          "prose prose-invert max-w-none text-surface-200",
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
        {renderSimpleMarkdown(text)}
      </div>
    </div>
  );
}

function renderSimpleMarkdown(text: string) {
  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];
  let inCodeBlock = false;
  let codeContent = "";

  const flushList = () => {
    if (listItems.length > 0) {
      elements.push(
        <ul key={`ul-${elements.length}`} className="list-disc list-inside space-y-0.5 mb-2">
          {listItems.map((item, i) => (
            <li key={i} className="text-surface-300">{formatInline(item)}</li>
          ))}
        </ul>,
      );
      listItems = [];
    }
  };

  for (const line of lines) {
    if (line.startsWith("```")) {
      if (inCodeBlock) {
        elements.push(
          <pre
            key={`code-${elements.length}`}
            className="bg-surface-800 rounded-lg p-2 text-xs text-surface-300 overflow-x-auto mb-2"
          >
            <code>{codeContent}</code>
          </pre>,
        );
        codeContent = "";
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

    if (line.startsWith("# ")) {
      flushList();
      elements.push(<h1 key={elements.length} className="text-lg font-semibold text-surface-100 mb-1">{formatInline(line.slice(2))}</h1>);
    } else if (line.startsWith("## ")) {
      flushList();
      elements.push(<h2 key={elements.length} className="text-base font-semibold text-surface-100 mb-1">{formatInline(line.slice(3))}</h2>);
    } else if (line.startsWith("### ")) {
      flushList();
      elements.push(<h3 key={elements.length} className="text-sm font-semibold text-surface-100 mb-1">{formatInline(line.slice(4))}</h3>);
    } else if (line.match(/^[-*] /)) {
      listItems.push(line.slice(2));
    } else if (line.match(/^\d+\. /)) {
      listItems.push(line.replace(/^\d+\. /, ""));
    } else if (line.trim() === "") {
      flushList();
      elements.push(<div key={elements.length} className="h-2" />);
    } else {
      flushList();
      elements.push(<p key={elements.length} className="text-surface-300 mb-1">{formatInline(line)}</p>);
    }
  }
  flushList();

  return <>{elements}</>;
}

function formatInline(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i} className="font-semibold text-surface-100">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={i} className="bg-surface-800 px-1 rounded text-xs text-accent-400">{part.slice(1, -1)}</code>;
    }
    return part;
  });
}
