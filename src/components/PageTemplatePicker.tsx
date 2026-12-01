import {
  FileText, Home, CalendarCheck, Landmark, BarChart3, Minus, Palette, Heart, X,
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import { iconButtonClass } from "@/components/ui/button-styles.js";
import { PAGE_TEMPLATES, scaleTemplateWidgets, type PageTemplate } from "@/core/page-templates.js";
import { usePageStore, type Page } from "@/stores/page-store.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { useLayoutStore } from "@/stores/layout-store.js";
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
  /** Called with the new page; `isBlank` lets the caller start a rename. */
  onCreated?: (page: Page, isBlank: boolean) => void;
}

/** "Page 3", skipping names that are already taken. */
function nextBlankName(pages: Page[]): string {
  const taken = new Set(pages.map((p) => p.name.toLowerCase()));
  for (let n = pages.length + 1; ; n++) {
    const name = `Page ${n}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}

/** Template name, de-duplicated with a counter if needed. */
function uniqueName(base: string, pages: Page[]): string {
  const taken = new Set(pages.map((p) => p.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const name = `${base} ${n}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}

export function PageTemplatePicker({ onClose, onCreated }: PageTemplatePickerProps) {
  const addPage = usePageStore((s) => s.addPage);
  const pages = usePageStore((s) => s.pages);
  const addWidget = useWidgetStore((s) => s.addWidget);
  const columns = useLayoutStore((s) => s.gridConfig.columns);
  const addToast = useToastStore((s) => s.addToast);

  const handleSelect = (template: PageTemplate) => {
    const isBlank = template.id === "blank";
    const pageName = isBlank ? nextBlankName(pages) : uniqueName(template.name, pages);
    const pageId = addPage(pageName);
    const widgets = scaleTemplateWidgets(template.widgets(pageId), columns);
    for (const w of widgets) {
      addWidget(w);
    }
    if (widgets.length > 0) {
      addToast(`Created “${pageName}” with ${widgets.length} widgets`, "success");
    }
    onClose();
    onCreated?.({ id: pageId, name: pageName }, isBlank);
  };

  return (
    <DialogOverlay
      onClose={onClose}
      label="New page"
      className="fixed inset-0 z-[100] flex items-center justify-center"
      style={{ fontSize: "16px" }}
    >
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface-900 ring-1 ring-surface-700/50 rounded-xl shadow-2xl shadow-black/60 p-6 max-w-lg w-full mx-4 max-h-[85vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-surface-50">New page</h3>
            <p className="text-sm text-surface-400 mt-2">
              Start blank or from a template — you can rearrange everything later.
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className={iconButtonClass("-mr-2 -mt-1")}>
            <X size={20} />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-6">
          {PAGE_TEMPLATES.map((template) => (
            <button
              key={template.id}
              onClick={() => handleSelect(template)}
              className={cn(
                "flex items-start gap-3 p-3 rounded-xl text-left transition-colors duration-150 cursor-pointer",
                "bg-surface-800/40 ring-1 ring-surface-700/40",
                "hover:bg-surface-800/80 hover:ring-surface-600/50",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
              )}
            >
              <div className="w-9 h-9 rounded-lg bg-surface-700/50 flex items-center justify-center shrink-0 text-surface-300">
                {templateIcons[template.id] ?? <FileText size={20} />}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium text-surface-100">{template.name}</div>
                <div className="text-xs text-surface-400 leading-snug mt-0.5">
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
