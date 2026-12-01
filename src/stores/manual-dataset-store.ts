import { create } from "zustand";
import { persist } from "zustand/middleware";
import { persistLocalStorage } from "./persist-storage.js";
import type { DataFieldDescriptor, NormalizedRecord } from "@/core/types/common.js";

export interface ManualDatasetConfig {
  id: string;
  displayName: string;
  description?: string;
  fields: Record<string, DataFieldDescriptor>;
  records: NormalizedRecord[];
  createdAt: number;
  updatedAt: number;
}

interface ManualDatasetStore {
  datasets: ManualDatasetConfig[];
  addDataset: (config: Omit<ManualDatasetConfig, "id" | "createdAt" | "updatedAt">) => string;
  updateDataset: (id: string, updates: Partial<ManualDatasetConfig>) => void;
  removeDataset: (id: string) => void;
  getDataset: (id: string) => ManualDatasetConfig | undefined;
}

export const useManualDatasetStore = create<ManualDatasetStore>()(
  persist(
    (set, get) => ({
      datasets: [],

      addDataset: (config) => {
        const id = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const now = Date.now();
        const dataset: ManualDatasetConfig = {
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
      name: "nova-tab-manual-datasets",
      storage: persistLocalStorage,
    },
  ),
);
