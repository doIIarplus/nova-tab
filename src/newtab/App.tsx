import { useEffect, useState, useRef, useMemo, useCallback, useSyncExternalStore } from "react";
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
import { isAnyDialogOpen } from "@/components/ui/DialogOverlay.js";
import { menuItemClass } from "@/components/ui/button-styles.js";
import { useToastStore } from "@/stores/toast-store.js";
import { hasStoredValue } from "@/stores/persist-storage.js";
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

const DARK_QUERY = "(prefers-color-scheme: dark)";

/** Live OS dark-mode preference. Subscribing (instead of reading matchMedia
 *  once during render) means "System" mode re-derives the theme preset's
 *  inline CSS variables when the OS flips — not just the data-theme attr. */
function useSystemPrefersDark() {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(DARK_QUERY);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => window.matchMedia(DARK_QUERY).matches,
  );
}

/** Set once the starter widgets have been offered, so deliberately clearing
 *  the dashboard later doesn't resurrect them on the next tab open. */
const SEEDED_KEY = "nova-tab-seeded";
const ONBOARDING_KEY = "nova-tab-onboarding-seen";

function readFlag(key: string, fallback: boolean): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return fallback;
  }
}

function writeFlag(key: string) {
  try {
    localStorage.setItem(key, "1");
  } catch {
    // storage unavailable — non-fatal
  }
}

/** Global shortcuts stand down while the user is typing somewhere. */
function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

const PASTE_SHORTCUT =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘V" : "Ctrl+V";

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
    title: "Quick links",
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
  const systemPrefersDark = useSystemPrefersDark();
  const resolvedMode: "dark" | "light" =
    themeMode === "system" ? (systemPrefersDark ? "dark" : "light") : themeMode;

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", resolvedMode);
    // Native controls (scrollbars, date pickers, selects) follow the theme too.
    root.style.colorScheme = resolvedMode;
    return () => {
      root.removeAttribute("data-theme");
      root.style.colorScheme = "";
    };
  }, [resolvedMode]);

  // Apply app theme color overrides and font
  const themeId = useThemeStore((s) => s.themeId);
  const fontFamily = useThemeStore((s) => s.fontFamily);
  const bgImage = useThemeStore((s) => s.bgImage);
  const bgImageOpacity = useThemeStore((s) => s.bgImageOpacity);

  const themeVars = useMemo(() => {
    const preset = getAppThemeById(themeId);
    if (!preset) return {};
    return appThemeToVars(preset, resolvedMode);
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

  // Seed starter widgets on a true first run only. Once seeded (or once any
  // widgets exist) the flag sticks, so an intentionally empty dashboard stays
  // empty instead of being re-populated on every new tab.
  useEffect(() => {
    if (!hydrated) return;
    if (readFlag(SEEDED_KEY, true)) return;
    // A persisted (even empty) widget list means this isn't a fresh install.
    if (widgets.length === 0 && !hasStoredValue("nova-tab-widgets")) {
      defaultWidgets.forEach((w) => addWidget(w));
    }
    writeFlag(SEEDED_KEY);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // Retry any errored connectors on tab open. Alarm-based fetches don't fire
  // when a tab opens, so without this a stale AUTH_EXPIRED state from the
  // last alarm tick would keep showing "signed out" even though the stored
  // refresh token can mint a fresh access token.
  useEffect(() => {
    if (!hydrated) return;
    if (typeof chrome === "undefined" || !chrome.runtime) return;
    chrome.runtime.sendMessage({ type: "RETRY_ERRORED" }, () => {
      // Read lastError so a sleeping service worker doesn't log noise.
      void chrome.runtime.lastError;
    });
  }, [hydrated]);

  const [menuOpen, setMenuOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const closeMenu = useCallback((restoreFocus = false) => {
    setMenuOpen(false);
    setPickerOpen(false);
    if (restoreFocus) menuButtonRef.current?.focus();
  }, []);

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
  // The empty-page "Add widget" button (GridContainer) opens the picker.
  useEffect(() => {
    const handler = () => {
      setMenuOpen(true);
      setPickerOpen(true);
    };
    window.addEventListener("nova:open-widget-picker", handler);
    return () => window.removeEventListener("nova:open-widget-picker", handler);
  }, []);

  // First-run hint pointing at the (otherwise invisible) hamburger menu.
  const [onboardingSeen, setOnboardingSeen] = useState(() => readFlag(ONBOARDING_KEY, true));
  const dismissOnboarding = () => {
    setOnboardingSeen(true);
    writeFlag(ONBOARDING_KEY);
  };
  const addToast = useToastStore((s) => s.addToast);

  const handleRefreshAll = () => {
    if (refreshingAll) return;
    if (typeof chrome === "undefined" || !chrome.runtime) return;
    setRefreshingAll(true);
    chrome.runtime.sendMessage(
      { type: "REFRESH_ALL" },
      (response: { ok: boolean; count?: number } | undefined) => {
        const failed = !!chrome.runtime.lastError || !response?.ok;
        setRefreshingAll(false);
        closeMenu();
        if (failed) {
          addToast("Couldn't refresh your data — reload the tab and try again", "error");
          return;
        }
        const count = response?.count ?? 0;
        addToast(
          count === 0
            ? "No connectors to refresh yet"
            : `Refreshed ${count} connector${count === 1 ? "" : "s"}`,
          "success",
        );
      },
    );
  };

  const handlePaste = useCallback(() => {
    pasteWidget(currentPageId);
    addToast("Widget pasted", "success");
  }, [pasteWidget, currentPageId, addToast]);

  // Ctrl/Cmd+V pastes a copied widget onto the current page — but never while
  // typing, and never into the page hidden behind an open dialog.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() !== "v") return;
      if (isTypingTarget(e.target) || isAnyDialogOpen()) return;
      if (!useWidgetStore.getState().clipboard) return;
      e.preventDefault();
      handlePaste();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [handlePaste]);

  // Close menu on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeMenu();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      // Nested popovers (widget picker, grid settings) close themselves on
      // Escape first and mark the event handled.
      if (e.key !== "Escape" || e.defaultPrevented) return;
      closeMenu(true);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen, closeMenu]);

  // Move focus into the menu when it opens. Keyboard users land on the first
  // item; mouse users see no ring thanks to :focus-visible.
  useEffect(() => {
    if (!menuOpen || pickerOpen) return;
    menuPanelRef.current?.querySelector<HTMLElement>("button:not([disabled])")?.focus();
  }, [menuOpen, pickerOpen]);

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
          // JSON-quote the URL so parentheses/quotes in it can't break the CSS.
          style={{ backgroundImage: `url(${JSON.stringify(bgImage)})`, opacity: bgImageOpacity }}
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
      <main className="relative z-10 min-h-screen p-2 pb-20">
        <AuthWarningBar />
        <GridContainer />
      </main>

      {/* Page tabs — bottom center */}
      <PageTabs />
      <ToastContainer />

      {/* First-run onboarding hint anchored to the hamburger menu */}
      {!onboardingSeen && !menuOpen && (
        <div
          role="note"
          className="fixed bottom-20 right-6 z-50 max-w-[260px] rounded-lg bg-surface-850/95 backdrop-blur-md ring-1 ring-surface-700/50 shadow-md shadow-black/30 p-3"
          style={{ fontSize: "16px" }}
        >
          <p className="text-sm text-surface-100 font-medium">Welcome to Nova Tab</p>
          <p className="text-sm text-surface-300 mt-1">
            Open the menu below to add widgets, connect your data, and change the
            theme.
          </p>
          <button
            onClick={dismissOnboarding}
            className="mt-2 px-2.5 py-1 rounded-lg text-sm font-medium text-accent-400 hover:bg-surface-800/60 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
          >
            Got it
          </button>
        </div>
      )}

      {/* Hamburger menu — bottom right */}
      <div ref={menuRef} style={{ fontSize: "16px" }} className="fixed bottom-6 right-6 z-50">
        {menuOpen && (
          <div
            id="nova-main-menu"
            ref={menuPanelRef}
            role="group"
            aria-label="Main menu"
            className="absolute bottom-full right-0 mb-2 bg-surface-850/95 backdrop-blur-md ring-1 ring-surface-700/50 rounded-xl shadow-2xl shadow-black/60 p-2 min-w-[220px] flex flex-col gap-0.5"
          >
            <WidgetPicker
              open={pickerOpen}
              onOpenChange={setPickerOpen}
              onAdd={() => closeMenu()}
            />
            {clipboard && (
              <button
                onClick={() => { handlePaste(); closeMenu(); }}
                className={menuItemClass}
              >
                <ClipboardPaste size={16} />
                <span className="flex-1">Paste widget</span>
                <kbd className="text-xs text-surface-500 font-sans">{PASTE_SHORTCUT}</kbd>
              </button>
            )}
            <div className="h-px bg-surface-700/50 my-0.5" role="separator" />
            <ConnectorManager
              onOpenTables={() => { setShowTables(true); closeMenu(); }}
              openRequest={connectorOpenRequest}
              onOpenRequestHandled={() => setConnectorOpenRequest(null)}
            />
            <button
              onClick={handleRefreshAll}
              disabled={refreshingAll}
              className={menuItemClass}
            >
              <RefreshCw size={16} className={refreshingAll ? "animate-spin" : ""} />
              <span>{refreshingAll ? "Refreshing…" : "Refresh all data"}</span>
            </button>
            <div className="h-px bg-surface-700/50 my-0.5" role="separator" />
            <button
              onClick={() => { setShowWorkbench(true); closeMenu(); }}
              className={menuItemClass}
            >
              <Search size={16} />
              <span>Query workbench</span>
            </button>
            <div className="h-px bg-surface-700/50 my-0.5" role="separator" />
            <GridConfigPanel />
            <ThemeToggle />
            <button
              onClick={() => { setShowImportPage(true); closeMenu(); }}
              className={menuItemClass}
            >
              <Upload size={16} />
              <span>Import page</span>
            </button>
            <button
              onClick={() => { setShowDocs(true); closeMenu(); }}
              className={menuItemClass}
            >
              <BookOpen size={16} />
              <span>Widget docs</span>
            </button>
            <button
              onClick={() => { setShowSettings(true); closeMenu(); }}
              className={menuItemClass}
            >
              <Settings size={16} />
              <span>Settings</span>
            </button>
          </div>
        )}
        <button
          ref={menuButtonRef}
          onClick={() => {
            if (menuOpen) closeMenu();
            else setMenuOpen(true);
            if (!onboardingSeen) dismissOnboarding();
          }}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-haspopup="true"
          aria-expanded={menuOpen}
          aria-controls={menuOpen ? "nova-main-menu" : undefined}
          className="w-10 h-10 rounded-full bg-surface-900/80 backdrop-blur-md ring-1 ring-surface-700/50 shadow-lg flex items-center justify-center text-surface-400 hover:text-surface-100 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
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
