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
  gdocs: "text-blue-400",
  gsheets: "text-green-400",
  gslides: "text-yellow-400",
  maps: "text-red-400",
  youtube: "text-red-400",
  github: "text-surface-200",
};

export function SmartChipView({ node }: NodeViewProps) {
  const { url, title, favicon, chipType = "link" } = node.attrs as {
    url: string;
    title: string;
    favicon: string | null;
    chipType: ChipType;
  };

  const Icon = chipIcons[chipType] ?? ExternalLink;
  const iconColor = chipColors[chipType] ?? "";
  const displayTitle = title || new URL(url).hostname;

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    window.open(url, "_blank", "noopener");
  };

  return (
    <NodeViewWrapper
      as="span"
      className="smart-chip"
      contentEditable={false}
      data-type="smart-chip"
      onClick={handleClick}
      title={url}
    >
      {favicon ? (
        <img src={favicon} alt="" className="chip-favicon" />
      ) : (
        <Icon size={12} className={iconColor} />
      )}
      <span className="chip-title">{displayTitle}</span>
    </NodeViewWrapper>
  );
}
