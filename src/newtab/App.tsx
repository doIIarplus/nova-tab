import { useEffect, useState, useRef, useMemo, useSyncExternalStore } from "react";
import { Search, Settings, Menu, X, ClipboardPaste, BookOpen, Upload, RefreshCw } from "lucide-react";
import { VaultGate } from "@/components/VaultGate.js";
import { GridContainer } from "@/grid/GridContainer.js";
import { WidgetPicker } from "@/components/WidgetPicker.js";
import { GridConfigPanel } from "@/grid/GridConfigPanel.js";
import { ConnectorManager } from "@/components/ConnectorManager.js";
import { ThemeToggle } from "@/components/ThemeToggle.js";
import { PageTabs } from "@/components/PageTabs.js";
import { AuthWarningBar } from "@/components/AuthWarningBar.js";
import { ToastContainer } from "@/components/ui/ToastContainer.js";
import { useToastStore } from "@/stores/toast-store.js";
import { QueryWorkbench } from "@/components/query-workbench/QueryWorkbench.js";
import { GlobalSettings } from "@/components/GlobalSettings.js";
import { WidgetDocsModal } from "@/components/WidgetDocsModal.js";
import { ManualDatasetManager } from "@/components/ManualDatasetEditor.js";
import { PageImportModal } from "@/components/PageImportModal.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { usePageStore } from "@/stores/page-store.js";
import { useThemeStore } from "@/stores/theme-store.js";
import { usePageSecurityStore } from "@/stores/page-security-store.js";
import { getAppThemeById, appThemeToVars } from "@/core/themes/app-themes.js";
import type { WidgetConfig } from "@/core/types/widget.js";

/** Block rendering until all persisted stores have loaded from chrome.storage. */
function useStoresHydrated() {
  return useSyncExternalStore(
    (onStoreChange) => {
      const unsubs = [
        useWidgetStore.persist.onFinishHydration(onStoreChange),
        usePageStore.persist.onFinishHydration(onStoreChange),
        useThemeStore.persist.onFinishHydration(onStoreChange),
      ];
      return () => unsubs.forEach((u) => u());
    },
    () =>
      useWidgetStore.persist.hasHydrated() &&
      usePageStore.persist.hasHydrated() &&
      useThemeStore.persist.hasHydrated(),
  );
}

const defaultWidgets: WidgetConfig[] = [
  {
    instanceId: "clock-default",
    pageId: "home",
    title: "Clock",
    displayTypeId: "clock",
    layout: { x: 3, y: 0, w: 6, h: 2, minW: 2, minH: 2 },
    dataSources: [],
    pipeline: { steps: [] },
    displayOptions: { use24h: false },
    hasInteractiveState: false,
    style: { showHeader: false, backgroundColor: "transparent" },
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    instanceId: "greeting-default",
    pageId: "home",
    title: "Greeting",
    displayTypeId: "greeting",
    layout: { x: 3, y: 2, w: 6, h: 1, minW: 3, minH: 1 },
    dataSources: [],
    pipeline: { steps: [] },
    displayOptions: { name: "" },
    hasInteractiveState: false,
    style: { showHeader: false, backgroundColor: "transparent" },
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    instanceId: "quicklinks-default",
    pageId: "home",
    title: "Quick Links",
    displayTypeId: "quick-links",
    layout: { x: 3, y: 3, w: 6, h: 2, minW: 2, minH: 2 },
    dataSources: [],
    pipeline: { steps: [] },
    displayOptions: {},
    hasInteractiveState: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
];

export default function App() {
  const hydrated = useStoresHydrated();
  const widgets = useWidgetStore((s) => s.widgets);
  const addWidget = useWidgetStore((s) => s.addWidget);
  const clipboard = useWidgetStore((s) => s.clipboard);
  const pasteWidget = useWidgetStore((s) => s.pasteWidget);
  const currentPageId = usePageStore((s) => s.currentPageId);
  const [showWorkbench, setShowWorkbench] = useState(false);
  const [editDerivedId, setEditDerivedId] = useState<string | undefined>();
  const [showSettings, setShowSettings] = useState(false);
  const [showTables, setShowTables] = useState(false);
  const [showDocs, setShowDocs] = useState(false);
  const [showImportPage, setShowImportPage] = useState(false);

  // Hydrate page security session store (chrome.storage.session)
  const hydratePageSecurity = usePageSecurityStore((s) => s.hydrate);
  useEffect(() => {
    hydratePageSecurity();
  }, [hydratePageSecurity]);

  // Apply text scale to document root
  const textScale = useThemeStore((s) => s.textScale);
  useEffect(() => {
    document.documentElement.style.fontSize = `${textScale * 16}px`;
    return () => { document.documentElement.style.fontSize = ""; };
  }, [textScale]);

  const themeMode = useThemeStore((s) => s.mode);
  useEffect(() => {
    const resolved =
      themeMode === "system"
        ? window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
        : themeMode;
    document.documentElement.setAttribute("data-theme", resolved);
    return () => document.documentElement.removeAttribute("data-theme");
  }, [themeMode]);

  // Listen for system theme changes when mode is "system"
  useEffect(() => {
    if (themeMode !== "system") return;
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (e: MediaQueryListEvent) => {
      document.documentElement.setAttribute("data-theme", e.matches ? "dark" : "light");
    };
    mql.addEventListener("change", handler);
    return () => mql.removeEventListener("change", handler);
  }, [themeMode]);

  // Apply app theme color overrides and font
  const themeId = useThemeStore((s) => s.themeId);
  const fontFamily = useThemeStore((s) => s.fontFamily);
  const bgImage = useThemeStore((s) => s.bgImage);
  const bgImageOpacity = useThemeStore((s) => s.bgImageOpacity);

  const resolvedMode = themeMode === "system"
    ? (typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
    : themeMode;

  const themeVars = useMemo(() => {
    const preset = getAppThemeById(themeId);
    if (!preset) return {};
    return appThemeToVars(preset, resolvedMode as "dark" | "light");
  }, [themeId, resolvedMode]);

  useEffect(() => {
    const root = document.documentElement;
    for (const [key, value] of Object.entries(themeVars)) {
      root.style.setProperty(key, value);
    }
    if (fontFamily) {
      root.style.setProperty("--app-font-family", fontFamily);
      document.body.style.fontFamily = fontFamily;
    } else {
      root.style.removeProperty("--app-font-family");
      const preset = getAppThemeById(themeId);
      document.body.style.fontFamily = preset?.fontFamily ?? "";
    }
    return () => {
      for (const key of Object.keys(themeVars)) {
        root.style.removeProperty(key);
      }
      root.style.removeProperty("--app-font-family");
      document.body.style.fontFamily = "";
    };
  }, [themeVars, fontFamily, themeId]);

  // Seed default widgets only after hydration confirms the store is truly empty
  useEffect(() => {
    if (hydrated && widgets.length === 0) {
      defaultWidgets.forEach(addWidget);
    }
  }, [hydrated]);

  // Retry any errored connectors on tab open. Alarm-based fetches don't fire
  // when a tab opens, so without this a stale AUTH_EXPIRED state from the
  // last alarm tick would keep showing "signed out" even though the stored
  // refresh token can mint a fresh access token.
  useEffect(() => {
    if (!hydrated) return;
    if (typeof chrome === "undefined" || !chrome.runtime) return;
    chrome.runtime.sendMessage({ type: "RETRY_ERRORED" });
  }, [hydrated]);

  const [menuOpen, setMenuOpen] = useState(false);
  const [refreshingAll, setRefreshingAll] = useState(false);
  // AuthWarningBar's "Fix" button opens the connector panel, which lives
  // inside the hamburger menu — so the request has to route through App.
  const [connectorOpenRequest, setConnectorOpenRequest] = useState<{
    instanceId?: string;
  } | null>(null);
  useEffect(() => {
    const handler = (e: Event) => {
      setMenuOpen(true);
      setConnectorOpenRequest({
        instanceId: (e as CustomEvent<{ instanceId?: string }>).detail?.instanceId,
      });
    };
    window.addEventListener("nova:open-connector-manager", handler);
    return () => window.removeEventListener("nova:open-connector-manager", handler);
  }, []);
  // First-run hint pointing at the (otherwise invisible) hamburger menu.
  const [onboardingSeen, setOnboardingSeen] = useState(() => {
    try {
      return localStorage.getItem("nova-tab-onboarding-seen") === "1";
    } catch {
      return true;
    }
  });
  const dismissOnboarding = () => {
    setOnboardingSeen(true);
    try {
      localStorage.setItem("nova-tab-onboarding-seen", "1");
    } catch {
      // storage unavailable — hint just reappears next open
    }
  };
  const addToast = useToastStore((s) => s.addToast);
  const menuRef = useRef<HTMLDivElement>(null);

  const handleRefreshAll = () => {
    if (refreshingAll) return;
    if (typeof chrome === "undefined" || !chrome.runtime) return;
    setRefreshingAll(true);
    chrome.runtime.sendMessage(
      { type: "REFRESH_ALL" },
      (response: { ok: boolean; count?: number } | undefined) => {
        setRefreshingAll(false);
        setMenuOpen(false);
        if (response?.ok) {
          addToast(
            `Refreshed ${response.count ?? 0} connector${response.count === 1 ? "" : "s"}`,
            "success",
          );
        } else {
          addToast("Refresh failed", "error");
        }
      },
    );
  };

  // Ctrl+V to paste copied widget
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "v") {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement)?.isContentEditable) return;
        if (!useWidgetStore.getState().clipboard) return;
        e.preventDefault();
        pasteWidget(currentPageId);
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [pasteWidget, currentPageId]);

  // Close menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [menuOpen]);

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-surface-950">
        <div className="fixed inset-0 bg-gradient-to-br from-surface-950 via-surface-900 to-surface-950" />
      </div>
    );
  }

  return (
    <VaultGate>
    <div className="min-h-screen bg-surface-950 relative">
      {/* Background */}
      <div className="fixed inset-0 bg-gradient-to-br from-surface-950 via-surface-900 to-surface-950" />
      {bgImage && (
        <div
          className="fixed inset-0 bg-cover bg-center bg-no-repeat"
          style={{ backgroundImage: `url(${bgImage})`, opacity: bgImageOpacity }}
        />
      )}
      {/* Ambient top glow — the dark-blue variant washed out light mode */}
      <div
        className={
          resolvedMode === "dark"
            ? "fixed inset-0 bg-[radial-gradient(ellipse_at_top,oklch(0.25_0.05_260/0.3),transparent_70%)]"
            : "fixed inset-0 bg-[radial-gradient(ellipse_at_top,oklch(0.94_0.02_260/0.6),transparent_70%)]"
        }
      />

      {/* Grid */}
      <div className="relative z-10 min-h-screen p-2 pb-20">
        <AuthWarningBar />
        <GridContainer />
      </div>

      {/* Page tabs — bottom center */}
      <PageTabs />
      <ToastContainer />

      {/* First-run onboarding hint anchored to the hamburger menu */}
      {!onboardingSeen && !menuOpen && (
        <div className="fixed bottom-20 right-6 z-50 max-w-[260px] rounded-xl bg-surface-900/95 backdrop-blur-md border border-surface-700/50 shadow-2xl p-3">
          <p className="text-sm text-surface-100 font-medium">Welcome to Nova Tab</p>
          <p className="text-sm text-surface-300 mt-1">
            Open the menu below to add widgets, connect your data, and change the
            theme.
          </p>
          <button
            onClick={dismissOnboarding}
            className="mt-2 px-2.5 py-1 rounded-lg text-sm font-medium text-accent-400 hover:bg-surface-800/60 transition-colors cursor-pointer"
          >
            Got it
          </button>
        </div>
      )}

      {/* Hamburger menu — bottom right */}
      <div ref={menuRef} style={{ fontSize: "16px" }} className="fixed bottom-6 right-6 z-50">
        {menuOpen && (
          <div className="absolute bottom-full right-0 mb-2 bg-surface-900/95 backdrop-blur-md border border-surface-700/50 rounded-2xl shadow-2xl p-2 min-w-[200px] flex flex-col gap-0.5">
            <WidgetPicker onAdd={() => setMenuOpen(false)} />
            {clipboard && (
              <button
                onClick={() => { pasteWidget(currentPageId); setMenuOpen(false); }}
                aria-label="Paste widget"
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800/60 transition-colors cursor-pointer w-full text-left"
              >
                <ClipboardPaste size={16} />
                <span>Paste Widget</span>
              </button>
            )}
            <div className="h-px bg-surface-700/50 my-0.5" />
            <ConnectorManager
              onOpenTables={() => { setShowTables(true); setMenuOpen(false); }}
              openRequest={connectorOpenRequest}
              onOpenRequestHandled={() => setConnectorOpenRequest(null)}
            />
            <button
              onClick={handleRefreshAll}
              disabled={refreshingAll}
              aria-label="Refresh all data"
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800/60 disabled:opacity-50 transition-colors cursor-pointer w-full text-left"
            >
              <RefreshCw size={16} className={refreshingAll ? "animate-spin" : ""} />
              <span>{refreshingAll ? "Refreshing…" : "Refresh All"}</span>
            </button>
            <div className="h-px bg-surface-700/50 my-0.5" />
            <button
              onClick={() => { setShowWorkbench(true); setMenuOpen(false); }}
              aria-label="Query workbench"
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800/60 transition-colors cursor-pointer w-full text-left"
            >
              <Search size={16} />
              <span>Query</span>
            </button>
            <div className="h-px bg-surface-700/50 my-0.5" />
            <GridConfigPanel />
            <ThemeToggle />
            <button
              onClick={() => { setShowImportPage(true); setMenuOpen(false); }}
              aria-label="Import page"
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800/60 transition-colors cursor-pointer w-full text-left"
            >
              <Upload size={16} />
              <span>Import Page</span>
            </button>
            <button
              onClick={() => { setShowDocs(true); setMenuOpen(false); }}
              aria-label="Widget documentation"
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800/60 transition-colors cursor-pointer w-full text-left"
            >
              <BookOpen size={16} />
              <span>Docs</span>
            </button>
            <button
              onClick={() => { setShowSettings(true); setMenuOpen(false); }}
              aria-label="Global settings"
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-surface-300 hover:text-surface-100 hover:bg-surface-800/60 transition-colors cursor-pointer w-full text-left"
            >
              <Settings size={16} />
              <span>Settings</span>
            </button>
          </div>
        )}
        <button
          onClick={() => {
            setMenuOpen(!menuOpen);
            if (!onboardingSeen) dismissOnboarding();
          }}
          aria-label="Menu"
          className="w-10 h-10 rounded-full bg-surface-900/80 backdrop-blur-md border border-surface-700/50 shadow-lg flex items-center justify-center text-surface-400 hover:text-surface-100 transition-colors cursor-pointer"
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {showWorkbench && <QueryWorkbench onClose={() => { setShowWorkbench(false); setEditDerivedId(undefined); }} initialDerivedId={editDerivedId} />}
      {showSettings && <GlobalSettings onClose={() => setShowSettings(false)} />}
      {showTables && (
        <ManualDatasetManager
          onClose={() => setShowTables(false)}
          onEditDerived={(id) => {
            setShowTables(false);
            setEditDerivedId(id);
            setShowWorkbench(true);
          }}
        />
      )}
      {showDocs && <WidgetDocsModal onClose={() => setShowDocs(false)} />}
      {showImportPage && <PageImportModal onClose={() => setShowImportPage(false)} />}
    </div>
    </VaultGate>
  );
}
