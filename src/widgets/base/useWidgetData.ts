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

export function useWidgetData(config: WidgetConfig) {
  const queries = useQueries({
    queries: config.dataSources.map((source) => ({
      queryKey: ["widget-data", config.instanceId, source.connectorInstanceId],
      queryFn: async () => {
        // Manual datasets are stored inline in the store
        if (source.connectorInstanceId.startsWith("manual-")) {
          return resolveManualDataset(source.connectorInstanceId);
        }

        // Derived datasets are resolved by executing their query
        if (source.connectorInstanceId.startsWith("derived-")) {
          try {
            return await resolveDerivedDataset(source.connectorInstanceId);
          } catch {
            return null;
          }
        }

        const entry = await getStoredData(source.connectorInstanceId);
        if (!entry) return null;
        if (entry.status === "error" && entry.dataset.records.length === 0) {
          return null;
        }
        return datasetToTable(entry.dataset.fields, entry.dataset.records);
      },
      staleTime: 60_000,
      refetchInterval: 60_000,
    })),
  });

  const pipelineErrorRef = useRef<string | null>(null);

  const data = useMemo<DataTable | null>(() => {
    const tables = new Map<string, DataTable>();
    for (let i = 0; i < config.dataSources.length; i++) {
      const source = config.dataSources[i]!;
      const result = queries[i]?.data;
      if (result) {
        const key = source.alias ?? source.connectorInstanceId;
        tables.set(key, result);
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
  }, [queries.map((q) => q.data), config.pipeline]);

  const pipelineError = pipelineErrorRef.current;
  const isLoading = queries.some((q) => q.isLoading);
  const isFetching = queries.some((q) => q.isFetching);
  const isError = queries.some((q) => q.isError) || pipelineError !== null;
  const errors = [
    ...queries
      .filter((q) => q.error)
      .map((q, i) => ({
        message: q.error?.message ?? "Unknown error",
        connectorInstanceId: config.dataSources[i]?.connectorInstanceId,
      })),
    ...(pipelineError ? [{ message: `Pipeline: ${pipelineError}` }] : []),
  ];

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
      : ("fresh" as const);

  return {
    data,
    dataStatus,
    isLoading: isLoading || isRefreshing || isFetching,
    isError,
    errors,
    refetch,
  };
}
