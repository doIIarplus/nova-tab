import { useMemo, useCallback, useRef, useState } from "react";
import { LayoutGrid, Lock, Plus } from "lucide-react";
import {
  ResponsiveGridLayout,
  useContainerWidth,
  verticalCompactor,
  horizontalCompactor,
  noCompactor,
  collides,
  type Layout,
  type LayoutItem,
  type Compactor,
  type ResponsiveLayouts,
} from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import { useLayoutStore } from "@/stores/layout-store.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { usePageStore } from "@/stores/page-store.js";
import { usePageSecurityStore } from "@/stores/page-security-store.js";
import { WidgetShell } from "@/widgets/base/WidgetShell.js";
import { PageUnlockModal } from "@/components/PageUnlockModal.js";
import { buttonClass } from "@/components/ui/button-styles.js";

const compactors = {
  vertical: verticalCompactor,
  horizontal: horizontalCompactor,
} as const;

export function GridContainer() {
  const currentPageId = usePageStore((s) => s.currentPageId);
  const currentPage = usePageStore((s) => s.pages.find((p) => p.id === currentPageId));
  const securityHydrated = usePageSecurityStore((s) => s.hydrated);
  const unlocked = usePageSecurityStore((s) => s.unlockedPages[currentPageId] === true);

  // A locked page stays hidden until it's unlocked this browser session — this
  // also covers the page a new tab boots onto, not just tab clicks.
  if (currentPage?.lockType && !unlocked) {
    return (
      <LockedPage
        pageId={currentPageId}
        pageName={currentPage.name}
        lockType={currentPage.lockType}
        checking={!securityHydrated}
      />
    );
  }
  return <PageGrid pageId={currentPageId} />;
}

function LockedPage({
  pageId,
  pageName,
  lockType,
  checking,
}: {
  pageId: string;
  pageName: string;
  lockType: "pin" | "totp";
  checking: boolean;
}) {
  const [showUnlock, setShowUnlock] = useState(false);
  if (checking) return null;
  return (
    <div className="min-h-[70vh] flex items-center justify-center" style={{ fontSize: "16px" }}>
      <div className="flex flex-col items-center gap-3 text-center max-w-xs">
        <div className="w-12 h-12 rounded-full bg-surface-800/80 ring-1 ring-surface-700/50 flex items-center justify-center">
          <Lock size={20} className="text-surface-300" aria-hidden />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-surface-50">{pageName} is locked</h2>
          <p className="text-sm text-surface-400 mt-1">
            {lockType === "pin"
              ? "Enter the page PIN to view its widgets."
              : "Enter a code from your authenticator app to view its widgets."}
          </p>
        </div>
        <button onClick={() => setShowUnlock(true)} className={buttonClass("primary")} autoFocus>
          Unlock page
        </button>
      </div>
      {showUnlock && (
        <PageUnlockModal
          pageId={pageId}
          pageName={pageName}
          lockType={lockType}
          onClose={() => setShowUnlock(false)}
          onUnlocked={() => setShowUnlock(false)}
        />
      )}
    </div>
  );
}

function EmptyPage() {
  return (
    <div className="min-h-[70vh] flex items-center justify-center" style={{ fontSize: "16px" }}>
      <div className="flex flex-col items-center gap-2 text-center max-w-xs">
        <LayoutGrid size={20} className="text-surface-500" aria-hidden />
        <p className="text-sm font-medium text-surface-300">This page is empty</p>
        <p className="text-xs text-surface-500">
          Add a widget to start building your dashboard.
        </p>
        <button
          onClick={() => window.dispatchEvent(new CustomEvent("nova:open-widget-picker"))}
          className={buttonClass("secondary", "sm", "mt-1")}
        >
          <Plus size={14} />
          Add widget
        </button>
      </div>
    </div>
  );
}

function PageGrid({ pageId: currentPageId }: { pageId: string }) {
  const gridConfig = useLayoutStore((s) => s.gridConfig);
  const allWidgets = useWidgetStore((s) => s.widgets);
  const updateAllLayouts = useWidgetStore((s) => s.updateAllLayouts);

  const widgets = useMemo(
    () => allWidgets.filter((w) => w.pageId === currentPageId),
    [allWidgets, currentPageId],
  );
  const { width, containerRef, mounted } = useContainerWidth();

  // Track drag state for bounce-back compactor
  const dragStateRef = useRef<{
    draggingId: string | null;
    originalPositions: Map<string, { x: number; y: number; w: number; h: number }>;
  }>({ draggingId: null, originalPositions: new Map() });

  // Custom compactor: no compaction at rest, but restores displaced items during drag
  const bounceBackCompactor = useMemo<Compactor>(
    () => ({
      type: null,
      allowOverlap: false,
      compact(layout: Layout, cols: number): Layout {
        const { draggingId, originalPositions } = dragStateRef.current;
        if (!draggingId || originalPositions.size === 0) {
          return layout.map((item) => ({ ...item }));
        }

        const draggedItem = layout.find((item) => item.i === draggingId);
        if (!draggedItem) return layout.map((item) => ({ ...item }));

        // Place dragged item first, then try to restore others to original positions
        const placed: LayoutItem[] = [{ ...draggedItem }];

        for (const item of layout) {
          if (item.i === draggingId) continue;

          const orig = originalPositions.get(item.i);
          if (orig) {
            const restored = { ...item, x: orig.x, y: orig.y } as LayoutItem;
            const wouldCollide = placed.some((p) => collides(restored, p));
            placed.push(wouldCollide ? { ...item } : restored);
          } else {
            placed.push({ ...item });
          }
        }

        return placed;
      },
    }),
    [],
  );

  const layouts = useMemo<ResponsiveLayouts>(
    () => ({
      lg: widgets.map((w) => ({
        i: w.instanceId,
        x: w.layout.x,
        y: w.layout.y,
        w: w.layout.w,
        h: w.layout.h,
        minW: w.layout.minW ?? 1,
        minH: w.layout.minH ?? 1,
        maxW: w.layout.maxW,
        maxH: w.layout.maxH,
      })),
    }),
    [widgets],
  );

  const handleLayoutChange = useCallback(
    (layout: Layout) => {
      updateAllLayouts(
        layout.map((item) => ({
          i: item.i,
          x: item.x,
          y: item.y,
          w: item.w,
          h: item.h,
        })),
      );
    },
    [updateAllLayouts],
  );

  const handleDragStart = useCallback(
    (layout: Layout, _oldItem: LayoutItem | null, newItem: LayoutItem | null) => {
      if (!newItem) return;
      dragStateRef.current.draggingId = newItem.i;
      dragStateRef.current.originalPositions = new Map(
        layout.map((l) => [l.i, { x: l.x, y: l.y, w: l.w, h: l.h }]),
      );
    },
    [],
  );

  const handleDragStop = useCallback(() => {
    dragStateRef.current.draggingId = null;
    dragStateRef.current.originalPositions.clear();
  }, []);

  const compactType = gridConfig.compactType;
  const compactor = compactType
    ? compactors[compactType as keyof typeof compactors]
    : bounceBackCompactor;

  return (
    <div ref={containerRef}>
      {mounted && widgets.length === 0 && <EmptyPage />}
      {mounted && widgets.length > 0 && (
        <ResponsiveGridLayout
          width={width}
          className="layout"
          layouts={layouts}
          // Single breakpoint on purpose: layouts are only persisted for one
          // column count, so letting RGL derive md/sm layouts at narrow widths
          // would fire onLayoutChange with derived coords and overwrite the
          // user's saved layout. The grid scales via column width instead.
          breakpoints={{ lg: 0 }}
          cols={{ lg: gridConfig.columns }}
          rowHeight={gridConfig.rowHeight}
          margin={[gridConfig.margin[0], gridConfig.margin[1]]}
          containerPadding={[gridConfig.containerPadding[0], gridConfig.containerPadding[1]]}
          compactor={compactor}
          dragConfig={{ handle: ".widget-drag-handle", cancel: "input, textarea, select, button, a, [data-no-drag], [contenteditable]" }}
          onDragStart={handleDragStart}
          onDragStop={handleDragStop}
          onLayoutChange={handleLayoutChange}
        >
          {widgets.map((widget) => (
            <div key={widget.instanceId}>
              <WidgetShell config={widget} />
            </div>
          ))}
        </ResponsiveGridLayout>
      )}
    </div>
  );
}
