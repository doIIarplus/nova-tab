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
          } catch (e) {
            // Surface the reason (missing dataset, circular reference, bad
            // query) instead of rendering a silent empty widget.
            return {
              table: null,
              status: "error",
              fetchedAt: null,
              errorMessage: `Derived dataset: ${e instanceof Error ? e.message : "couldn't be computed"}`,
            };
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

  // Stable snapshot array: TanStack Query preserves each source's data
  // identity via structural sharing, so we reuse the previous array whenever
  // every element is unchanged. The pipeline then re-runs only when a source's
  // data actually changes (and the memo deps keep a fixed length, which React
  // requires — spreading a variable number of deps broke when sources were
  // added or removed).
  const rawSnapshots = queries.map((q) => q.data);
  const snapshotsRef = useRef(rawSnapshots);
  const prevSnapshots = snapshotsRef.current;
  const snapshots =
    prevSnapshots.length === rawSnapshots.length &&
    rawSnapshots.every((s, i) => s === prevSnapshots[i])
      ? prevSnapshots
      : rawSnapshots;
  snapshotsRef.current = snapshots;

  const { data, pipelineError } = useMemo<{
    data: DataTable | null;
    pipelineError: string | null;
  }>(() => {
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
      return { data: null, pipelineError: null };
    }
    if (tables.size === 0) {
      return { data: { fields: {}, rows: [] }, pipelineError: null };
    }

    try {
      return { data: executePipeline(tables, config.pipeline), pipelineError: null };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Unknown pipeline error";
      console.error("[useWidgetData] Pipeline error:", e);
      return { data: null, pipelineError: msg };
    }
  }, [config.dataSources, config.pipeline, snapshots]);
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
    ...(pipelineError
      ? [{ message: `A transform step failed: ${pipelineError}. Check the widget's query settings.` }]
      : []),
  ];

  // Oldest successful fetch across connector-backed sources, for "Updated Xm
  // ago" indicators. Null when every source is manual/derived.
  const lastUpdatedAt = snapshots.reduce<number | null>((oldest, s) => {
    if (s?.fetchedAt == null) return oldest;
    return oldest == null ? s.fetchedAt : Math.min(oldest, s.fetchedAt);
  }, null);

  const [isRefreshing, setIsRefreshing] = useState(false);
  // Latest queries without re-creating `refetch` on every render.
  const queriesRef = useRef(queries);
  queriesRef.current = queries;

  const refetch = useCallback(() => {
    const queries = queriesRef.current;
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
              () => {
                // Swallow "receiving end does not exist" — the storage read
                // below still refreshes from whatever is cached.
                void chrome.runtime.lastError;
                resolve();
              },
            );
          }),
      ),
    )
      .then(() => Promise.all(queries.map((q) => q.refetch())))
      .finally(() => setIsRefreshing(false));
  }, [config.dataSources]);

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
