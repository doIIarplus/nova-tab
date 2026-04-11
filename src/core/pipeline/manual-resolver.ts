import type { DataTable } from "@/core/types/common.js";
import { useManualDatasetStore } from "@/stores/manual-dataset-store.js";

/** Resolve a manual dataset by ID into a DataTable. */
export function resolveManualDataset(id: string): DataTable | null {
  const config = useManualDatasetStore.getState().getDataset(id);
  if (!config) return null;
  return { fields: config.fields, rows: config.records };
}
