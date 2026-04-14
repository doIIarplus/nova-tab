import {
  FileText, Home, CalendarCheck, Landmark, BarChart3, Minus, Palette, Heart,
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import { PAGE_TEMPLATES, type PageTemplate } from "@/core/page-templates.js";
import { usePageStore } from "@/stores/page-store.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { useToastStore } from "@/stores/toast-store.js";

const templateIcons: Record<string, React.ReactNode> = {
  blank: <FileText size={20} />,
  home: <Home size={20} />,
  productivity: <CalendarCheck size={20} />,
  finance: <Landmark size={20} />,
  "data-dashboard": <BarChart3 size={20} />,
  minimal: <Minus size={20} />,
  creative: <Palette size={20} />,
  wellness: <Heart size={20} />,
};

interface PageTemplatePickerProps {
  onClose: () => void;
}

export function PageTemplatePicker({ onClose }: PageTemplatePickerProps) {
  const addPage = usePageStore((s) => s.addPage);
  const pages = usePageStore((s) => s.pages);
  const addWidget = useWidgetStore((s) => s.addWidget);
  const addToast = useToastStore((s) => s.addToast);

  const handleSelect = (template: PageTemplate) => {
    const pageName = template.id === "blank"
      ? `Page ${pages.length + 1}`
      : template.name;
    const pageId = addPage(pageName);
    const widgets = template.widgets(pageId);
    for (const w of widgets) {
      addWidget(w);
    }
    if (widgets.length > 0) {
      addToast(`Created "${pageName}" with ${widgets.length} widgets`, "success");
    }
    onClose();
  };

  return (
    <DialogOverlay
      onClose={onClose}
      label="Choose page template"
      className="fixed inset-0 z-[100] flex items-center justify-center"
      style={{ fontSize: "16px" }}
    >
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface-900 border border-surface-700/50 rounded-2xl shadow-2xl p-5 max-w-lg w-full mx-4 max-h-[80vh] overflow-y-auto">
        <h3 className="text-base font-medium text-surface-100 mb-1">New Page</h3>
        <p className="text-xs text-surface-500 mb-4">Choose a template to get started.</p>

        <div className="grid grid-cols-2 gap-2">
          {PAGE_TEMPLATES.map((template) => (
            <button
              key={template.id}
              onClick={() => handleSelect(template)}
              className={cn(
                "flex items-start gap-3 p-3 rounded-xl text-left transition-all duration-150 cursor-pointer",
                "bg-surface-800/40 border border-surface-700/40",
                "hover:bg-surface-800/80 hover:border-surface-600/50",
              )}
            >
              <div className="w-9 h-9 rounded-lg bg-surface-700/50 flex items-center justify-center shrink-0 text-surface-400">
                {templateIcons[template.id] ?? <FileText size={20} />}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium text-surface-200">{template.name}</div>
                <div className="text-[11px] text-surface-500 leading-snug mt-0.5">
                  {template.description}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </DialogOverlay>
  );
}
