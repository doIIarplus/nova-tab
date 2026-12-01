import { NodeViewWrapper } from "@tiptap/react";
import type { NodeViewProps } from "@tiptap/react";
import {
  FileText,
  Sheet,
  Presentation,
  MapPin,
  Play,
  GitBranch,
  ExternalLink,
} from "lucide-react";
import type { ChipType } from "./smart-chip.js";

const chipIcons: Record<ChipType, React.ComponentType<{ size?: number; className?: string }>> = {
  link: ExternalLink,
  gdocs: FileText,
  gsheets: Sheet,
  gslides: Presentation,
  maps: MapPin,
  youtube: Play,
  github: GitBranch,
};

const chipColors: Record<ChipType, string> = {
  link: "",
  gdocs: "text-info-default",
  gsheets: "text-success-default",
  gslides: "text-warning-default",
  maps: "text-danger-default",
  youtube: "text-danger-default",
  github: "text-surface-200",
};

/** Only open web links — a chip's url can come from pasted HTML. */
function safeHttpUrl(url: string): URL | null {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

export function SmartChipView({ node }: NodeViewProps) {
  const { url, title, favicon, chipType = "link" } = node.attrs as {
    url: string;
    title: string;
    favicon: string | null;
    chipType: ChipType;
  };

  const Icon = chipIcons[chipType] ?? ExternalLink;
  const iconColor = chipColors[chipType] ?? "";
  const safe = safeHttpUrl(url);
  const displayTitle = title || safe?.hostname || url;

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (safe) window.open(safe.href, "_blank", "noopener,noreferrer");
  };

  return (
    <NodeViewWrapper
      as="span"
      className="smart-chip"
      contentEditable={false}
      data-type="smart-chip"
      onClick={handleClick}
      title={safe ? `Open ${safe.href}` : url}
      role="link"
    >
      {favicon ? (
        <img src={favicon} alt="" className="chip-favicon" referrerPolicy="no-referrer" />
      ) : (
        <Icon size={12} className={iconColor} />
      )}
      <span className="chip-title">{displayTitle}</span>
    </NodeViewWrapper>
  );
}
