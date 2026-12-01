/**
 * Resolves a derived dataset into a DataTable by loading its source data
 * and executing the configured pipeline or SQL query.
 */

import type { DataTable, DataFieldDescriptor, NormalizedRecord } from "@/core/types/common.js";
import { useDerivedDatasetStore, type DerivedDatasetConfig } from "@/stores/derived-dataset-store.js";
import { getStoredData } from "@/stores/connector-store.js";
import { executePipeline } from "./engine.js";
import { executeSqlQuery } from "./sql-engine.js";
import { resolveManualDataset } from "./manual-resolver.js";

/**
 * Resolve a derived dataset by ID.
 * Loads source data, detects cycles, and executes the query.
 */
export async function resolveDerivedDataset(
  id: string,
  visited: Set<string> = new Set(),
): Promise<DataTable> {
  // Cycle detection. `visited` is the current resolution *path*, not every
  // dataset seen so far: a diamond (A uses B and C, both use D) is fine and
  // must not be reported as a cycle, so the id is removed once resolved.
  if (visited.has(id)) {
    throw new Error(`Circular dependency detected: derived dataset "${id}" references itself`);
  }
  visited.add(id);
  try {
    return await resolveDerivedDatasetInner(id, visited);
  } finally {
    visited.delete(id);
  }
}

async function resolveDerivedDatasetInner(
  id: string,
  visited: Set<string>,
): Promise<DataTable> {
  const config = useDerivedDatasetStore.getState().getDataset(id);
  if (!config) {
    throw new Error(`Derived dataset "${id}" not found`);
  }

  // Load source data
  const sources = new Map<string, DataTable>();
  for (const source of config.sources) {
    const table = await loadSource(source.connectorInstanceId, visited);
    if (table) {
      sources.set(source.alias, table);
    }
  }

  if (sources.size === 0) {
    return { fields: {}, rows: [] };
  }

  // Execute query
  if (config.mode === "sql" && config.sql) {
    return executeSqlQuery(config.sql, sources);
  }

  if (config.pipeline) {
    return executePipeline(sources, config.pipeline);
  }

  // No query defined — return union of all sources
  const fields: Record<string, DataFieldDescriptor> = {};
  const rows: NormalizedRecord[] = [];
  for (const table of sources.values()) {
    Object.assign(fields, table.fields);
    for (const r of table.rows) rows.push(r);
  }
  return { fields, rows };
}

async function loadSource(
  connectorInstanceId: string,
  visited: Set<string>,
): Promise<DataTable | null> {
  // Manual datasets are resolved from the store
  if (connectorInstanceId.startsWith("manual-")) {
    return resolveManualDataset(connectorInstanceId);
  }

  // If the source is itself a derived dataset, resolve recursively
  if (connectorInstanceId.startsWith("derived-")) {
    return resolveDerivedDataset(connectorInstanceId, visited);
  }

  // Otherwise load from connector storage
  const entry = await getStoredData(connectorInstanceId);
  if (!entry) return null;
  return {
    fields: entry.dataset.fields,
    rows: entry.dataset.records,
  };
}
