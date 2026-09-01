import { useMemo, useCallback, useRef } from "react";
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
import { WidgetShell } from "@/widgets/base/WidgetShell.js";

const compactors = {
  vertical: verticalCompactor,
  horizontal: horizontalCompactor,
} as const;

export function GridContainer() {
  const gridConfig = useLayoutStore((s) => s.gridConfig);
  const currentPageId = usePageStore((s) => s.currentPageId);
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
      {mounted && (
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
