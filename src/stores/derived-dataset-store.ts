import { create } from "zustand";
import { persist } from "zustand/middleware";
import { persistSyncStorage } from "./persist-storage.js";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import type { TransformPipeline } from "@/core/types/transform.js";

export interface DerivedDatasetConfig {
  id: string;
  displayName: string;
  description?: string;
  mode: "pipeline" | "sql";
  sources: { connectorInstanceId: string; alias: string }[];
  pipeline?: TransformPipeline;
  sql?: string;
  outputSchema?: Record<string, DataFieldDescriptor>;
  createdAt: number;
  updatedAt: number;
}

interface DerivedDatasetStore {
  datasets: DerivedDatasetConfig[];
  addDataset: (config: Omit<DerivedDatasetConfig, "id" | "createdAt" | "updatedAt">) => string;
  updateDataset: (id: string, updates: Partial<DerivedDatasetConfig>) => void;
  removeDataset: (id: string) => void;
  getDataset: (id: string) => DerivedDatasetConfig | undefined;
}

export const useDerivedDatasetStore = create<DerivedDatasetStore>()(
  persist(
    (set, get) => ({
      datasets: [],

      addDataset: (config) => {
        const id = `derived-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const now = Date.now();
        const dataset: DerivedDatasetConfig = {
          ...config,
          id,
          createdAt: now,
          updatedAt: now,
        };
        set((s) => ({ datasets: [...s.datasets, dataset] }));
        return id;
      },

      updateDataset: (id, updates) =>
        set((s) => ({
          datasets: s.datasets.map((d) =>
            d.id === id ? { ...d, ...updates, updatedAt: Date.now() } : d,
          ),
        })),

      removeDataset: (id) =>
        set((s) => ({
          datasets: s.datasets.filter((d) => d.id !== id),
        })),

      getDataset: (id) => get().datasets.find((d) => d.id === id),
    }),
    {
      name: "nova-tab-derived-datasets",
      storage: persistSyncStorage,
    },
  ),
);
