import { create } from "zustand";
import { persist } from "zustand/middleware";
import { persistSyncStorage } from "./persist-storage.js";
import { DEFAULT_GRID_CONFIG, type GridConfig } from "@/core/types/grid.js";
import type { WidgetConfig } from "@/core/types/widget.js";

interface LayoutStore {
  gridConfig: GridConfig;
  setGridConfig: (config: Partial<GridConfig>) => void;
}

export const useLayoutStore = create<LayoutStore>()(
  persist(
    (set) => ({
      gridConfig: DEFAULT_GRID_CONFIG,
      setGridConfig: (config) =>
        set((s) => ({ gridConfig: { ...s.gridConfig, ...config } })),
    }),
    {
      name: "nova-tab-layout",
      storage: persistSyncStorage,
      version: 1,
      migrate: (persisted: any) => {
        // v0 → v1: change default compactType from "vertical" to null (free placement)
        if (persisted?.gridConfig?.compactType === "vertical") {
          return { ...persisted, gridConfig: { ...persisted.gridConfig, compactType: null } };
        }
        return persisted;
      },
    },
  ),
);
