import { useMemo, useRef, useState, useCallback } from "react";
import { useQueries } from "@tanstack/react-query";
import type { WidgetConfig } from "@/core/types/widget.js";
import type { DataTable, NormalizedRecord, DataFieldDescriptor } from "@/core/types/common.js";
import { executePipeline } from "@/core/pipeline/engine.js";
import { getStoredData } from "@/stores/connector-store.js";
import { resolveDerivedDataset } from "@/core/pipeline/derived-resolver.js";
import { resolveManualDataset } from "@/core/pipeline/manual-resolver.js";

function datasetToTable(
  fields: Record<string, DataFieldDescriptor>,
  records: NormalizedRecord[],
): DataTable {
  return { fields, rows: records };
}

/** Per-source snapshot: the table plus the stored entry's freshness metadata,
 *  so widgets can distinguish loading / empty / stale / errored sources. */
interface SourceSnapshot {
  table: DataTable | null;
  status: "fresh" | "stale" | "error" | "empty";
  fetchedAt: number | null;
  errorMessage?: string;
}

export function useWidgetData(config: WidgetConfig) {
  const queries = useQueries({
    queries: config.dataSources.map((source) => ({
      queryKey: ["widget-data", config.instanceId, source.connectorInstanceId],
      queryFn: async (): Promise<SourceSnapshot> => {
        // Manual datasets are stored inline in the store
        if (source.connectorInstanceId.startsWith("manual-")) {
          const table = await resolveManualDataset(source.connectorInstanceId);
          return { table: table ?? null, status: "fresh", fetchedAt: null };
        }

        // Derived datasets are resolved by executing their query
        if (source.connectorInstanceId.startsWith("derived-")) {
          try {
            const table = await resolveDerivedDataset(source.connectorInstanceId);
            return { table: table ?? null, status: "fresh", fetchedAt: null };
          } catch {
            return { table: null, status: "empty", fetchedAt: null };
          }
        }

        const entry = await getStoredData(source.connectorInstanceId);
        if (!entry) return { table: null, status: "empty", fetchedAt: null };
        if (entry.status === "error" && entry.dataset.records.length === 0) {
          return {
            table: null,
            status: "error",
            fetchedAt: entry.fetchedAt,
            errorMessage: entry.lastError?.message,
          };
        }
        // An errored fetch with cached data, an explicit stale mark, or data
        // past its expiry window all render as "stale": usable but aging.
        const expired = Date.now() > entry.expiresAt;
        const status =
          entry.status === "error" || entry.status === "stale" || expired
            ? "stale"
            : "fresh";
        return {
          table: datasetToTable(entry.dataset.fields, entry.dataset.records),
          status,
          fetchedAt: entry.fetchedAt,
          errorMessage:
            entry.status === "error" ? entry.lastError?.message : undefined,
        };
      },
      staleTime: 60_000,
      refetchInterval: 60_000,
    })),
  });

  const pipelineErrorRef = useRef<string | null>(null);

  // Stable references: TanStack Query preserves data identity across renders
  // via structural sharing, so spreading these into the memo deps means the
  // pipeline only re-executes when a source's data actually changes — not on
  // every render (a fresh `queries.map(...)` array would never be equal).
  const snapshots = queries.map((q) => q.data);

  const data = useMemo<DataTable | null>(() => {
    const tables = new Map<string, DataTable>();
    for (let i = 0; i < config.dataSources.length; i++) {
      const source = config.dataSources[i]!;
      const table = snapshots[i]?.table;
      if (table) {
        const key = source.alias ?? source.connectorInstanceId;
        tables.set(key, table);
      }
    }

    if (tables.size === 0 && config.dataSources.length > 0) {
      pipelineErrorRef.current = null;
      return null;
    }
    if (tables.size === 0) {
      pipelineErrorRef.current = null;
      return { fields: {}, rows: [] };
    }

    try {
      const result = executePipeline(tables, config.pipeline);
      pipelineErrorRef.current = null;
      return result;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Unknown pipeline error";
      console.error("[useWidgetData] Pipeline error:", e);
      pipelineErrorRef.current = msg;
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.dataSources, config.pipeline, ...snapshots]);

  const pipelineError = pipelineErrorRef.current;
  const isLoading = queries.some((q) => q.isLoading);
  const isFetching = queries.some((q) => q.isFetching);
  const isError =
    queries.some((q) => q.isError) ||
    snapshots.some((s) => s?.status === "error") ||
    pipelineError !== null;
  const isStale = snapshots.some((s) => s?.status === "stale");

  const errors = [
    ...queries
      .map((q, i) => ({ q, i }))
      .filter(({ q }) => q.error)
      .map(({ q, i }) => ({
        message: q.error?.message ?? "Unknown error",
        connectorInstanceId: config.dataSources[i]?.connectorInstanceId,
      })),
    ...snapshots
      .map((s, i) =>
        s?.errorMessage
          ? {
              message: s.errorMessage,
              connectorInstanceId: config.dataSources[i]?.connectorInstanceId,
            }
          : null,
      )
      .filter((e): e is { message: string; connectorInstanceId: string | undefined } => e !== null),
    ...(pipelineError ? [{ message: `Pipeline: ${pipelineError}` }] : []),
  ];

  // Oldest successful fetch across connector-backed sources, for "Updated Xm
  // ago" indicators. Null when every source is manual/derived.
  const lastUpdatedAt = snapshots.reduce<number | null>((oldest, s) => {
    if (s?.fetchedAt == null) return oldest;
    return oldest == null ? s.fetchedAt : Math.min(oldest, s.fetchedAt);
  }, null);

  const [isRefreshing, setIsRefreshing] = useState(false);

  const refetch = useCallback(() => {
    const connectorIds = config.dataSources
      .filter(
        (s) =>
          !s.connectorInstanceId.startsWith("manual-") &&
          !s.connectorInstanceId.startsWith("derived-"),
      )
      .map((s) => s.connectorInstanceId);

    if (connectorIds.length === 0 || typeof chrome === "undefined" || !chrome.runtime) {
      queries.forEach((q) => q.refetch());
      return;
    }

    setIsRefreshing(true);
    Promise.all(
      connectorIds.map(
        (id) =>
          new Promise<void>((resolve) => {
            chrome.runtime.sendMessage(
              { type: "REFRESH_CONNECTOR", instanceId: id },
              () => resolve(),
            );
          }),
      ),
    )
      .then(() => Promise.all(queries.map((q) => q.refetch())))
      .finally(() => setIsRefreshing(false));
  }, [config.dataSources, queries]);

  const dataStatus = isLoading
    ? ("loading" as const)
    : isError
      ? ("error" as const)
      : isStale
        ? ("stale" as const)
        : ("fresh" as const);

  return {
    data,
    dataStatus,
    lastUpdatedAt,
    isLoading: isLoading || isRefreshing || isFetching,
    isError,
    errors,
    refetch,
  };
}
