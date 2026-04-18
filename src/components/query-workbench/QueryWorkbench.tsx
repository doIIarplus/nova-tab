import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { Database, X, Play, Code, Rows3, Loader2, Save, Zap } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import { getStoredData, setStoredData, useConnectorStore } from "@/stores/connector-store.js";
import { useDerivedDatasetStore } from "@/stores/derived-dataset-store.js";
import { useManualDatasetStore } from "@/stores/manual-dataset-store.js";
import { resolveDerivedDataset } from "@/core/pipeline/derived-resolver.js";
import { executePipeline } from "@/core/pipeline/engine.js";
import { executeSqlQuery } from "@/core/pipeline/sql-engine.js";
import { connectorRegistry } from "@/core/registry/connector-registry.js";
import { getCredential } from "@/core/auth/token-cache.js";
import { resolveConfigMacros } from "@/core/connector-config-resolver.js";
import type { DataTable, DataFieldDescriptor } from "@/core/types/common.js";
import type { TransformPipeline, TransformStep, FilterStep, SortStep, GroupByStep, HavingStep, LimitStep, SelectFieldsStep } from "@/core/types/transform.js";
import { visualQueryToSql, validateSql, sqlToVisualQuery, type SqlValidation } from "./query-sync.js";

import { DatasetSelector, type SelectedSource } from "./DatasetSelector.js";
import { TimeRangePicker, resolveTimeRange, type TimeRange } from "./TimeRangePicker.js";
import { VisualQueryBuilder, emptyVisualQuery, type VisualQuery } from "./VisualQueryBuilder.js";
import { SqlEditor } from "./SqlEditor.js";
import { QueryResultsPanel } from "./QueryResultsPanel.js";
import { SaveQueryDialog } from "./SaveQueryDialog.js";
import { QueryHistoryPanel, useQueryHistory, type QueryHistoryEntry } from "./QueryHistory.js";
import { ExportMenu } from "./ExportMenu.js";

type Mode = "visual" | "sql";

export function QueryWorkbench({ onClose, initialDerivedId }: { onClose: () => void; initialDerivedId?: string }) {
  const [mode, setMode] = useState<Mode>("visual");
  const [sources, setSources] = useState<SelectedSource[]>([]);
  const [timeRange, setTimeRange] = useState<TimeRange>({ preset: "all" });
  const [visualQuery, setVisualQuery] = useState<VisualQuery>(emptyVisualQuery());
  const [sql, setSql] = useState("");

  const [result, setResult] = useState<DataTable | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);

  const [showSave, setShowSave] = useState(false);
  const [sqlValidation, setSqlValidation] = useState<SqlValidation | null>(null);
  const lastEditedBy = useRef<"visual" | "sql">("visual");
  // Ref to the latest runQuery so callbacks defined before it can invoke it
  // without re-declaring callbacks whenever runQuery changes.
  const runQueryRef = useRef<
    ((live?: boolean, overrides?: Record<string, Record<string, unknown>>) => Promise<void>) | null
  >(null);
  const { entries: historyEntries, addEntry: addHistoryEntry, clearHistory } = useQueryHistory();

  // Load derived dataset for editing
  const [editingDerivedId, setEditingDerivedId] = useState<string | undefined>(initialDerivedId);
  useEffect(() => {
    if (!initialDerivedId) return;
    const ds = useDerivedDatasetStore.getState().datasets.find((d) => d.id === initialDerivedId);
    if (!ds) return;
    // Resolve source types
    const resolvedSources: SelectedSource[] = ds.sources.map((src) => {
      let type: SelectedSource["type"] = "connector";
      let displayName = src.alias;
      if (src.connectorInstanceId.startsWith("manual-")) {
        type = "manual";
        const m = useManualDatasetStore.getState().datasets.find((d) => d.id === src.connectorInstanceId);
        if (m) displayName = m.displayName;
      } else if (src.connectorInstanceId.startsWith("derived-")) {
        type = "derived";
        const d = useDerivedDatasetStore.getState().datasets.find((dd) => dd.id === src.connectorInstanceId);
        if (d) displayName = d.displayName;
      } else {
        const inst = useConnectorStore.getState().instances.find((i) => i.instanceId === src.connectorInstanceId);
        if (inst) displayName = inst.displayName;
      }
      return { id: src.connectorInstanceId, alias: src.alias, type, displayName };
    });
    setSources(resolvedSources);
    if (ds.mode === "sql" && ds.sql) {
      lastEditedBy.current = "sql"; // prevent visual→SQL sync from overwriting
      setMode("sql");
      setSql(ds.sql);
    } else if (ds.pipeline) {
      setMode("visual");
      // Pipeline editing — keep SQL empty, visual query will be set via sync
    }
  }, [initialDerivedId]);

  // Load source schemas
  const [sourceSchemas, setSourceSchemas] = useState<Map<string, Record<string, DataFieldDescriptor>>>(new Map());
  const instances = useConnectorStore((s) => s.instances);
  const derivedDatasets = useDerivedDatasetStore((s) => s.datasets);
  const manualDatasets = useManualDatasetStore((s) => s.datasets);

  useEffect(() => {
    let cancelled = false;
    async function loadSchemas() {
      const schemas = new Map<string, Record<string, DataFieldDescriptor>>();
      for (const src of sources) {
        if (src.type === "manual") {
          const ds = manualDatasets.find((d) => d.id === src.id);
          if (ds?.fields) {
            schemas.set(src.id, ds.fields);
          }
        } else if (src.type === "derived") {
          const ds = derivedDatasets.find((d) => d.id === src.id);
          if (ds?.outputSchema) {
            schemas.set(src.id, ds.outputSchema);
          }
        } else {
          const entry = await getStoredData(src.id);
          if (entry) {
            schemas.set(src.id, entry.dataset.fields);
          }
        }
      }
      if (!cancelled) setSourceSchemas(schemas);
    }
    loadSchemas();
    return () => { cancelled = true; };
  }, [sources, derivedDatasets, manualDatasets]);

  // Combined fields from all sources (for visual builder)
  const allFields = useMemo(() => {
    const combined: Record<string, DataFieldDescriptor> = {};
    for (const [, schema] of sourceSchemas) {
      Object.assign(combined, schema);
    }
    return combined;
  }, [sourceSchemas]);

  // Aggregated output fields (for HAVING)
  const aggregatedFields = useMemo(() => {
    const fields: Record<string, DataFieldDescriptor> = {};
    for (const agg of visualQuery.aggregations) {
      fields[agg.outputField] = {
        type: "number",
        label: agg.outputLabel ?? agg.outputField,
      };
    }
    return fields;
  }, [visualQuery.aggregations]);

  // ─── Visual → SQL sync ────────────────────────────────
  // When the visual query changes (and user was editing visual side), regenerate SQL
  useEffect(() => {
    if (lastEditedBy.current !== "visual") return;
    const generated = visualQueryToSql(visualQuery, sources);
    setSql(generated);
  }, [visualQuery, sources]);

  // ─── SQL → Visual sync (debounced) ──────────────────
  // When SQL changes (and user was editing SQL side), validate + attempt parse back
  useEffect(() => {
    if (lastEditedBy.current !== "sql") return;
    const trimmed = sql.trim();
    if (!trimmed) {
      setSqlValidation(null);
      return;
    }

    const timer = setTimeout(async () => {
      const aliases = sources.map((s) => s.alias);
      // Build alias → column keys map for column validation
      const sourceColumns: Record<string, string[]> = {};
      for (const src of sources) {
        const schema = sourceSchemas.get(src.id);
        if (schema) sourceColumns[src.alias] = Object.keys(schema);
      }
      const result = await validateSql(trimmed, aliases, sourceColumns);
      setSqlValidation(result);

      if (result.valid) {
        const parsed = sqlToVisualQuery(trimmed, Object.keys(allFields));
        if (parsed) {
          lastEditedBy.current = "sql"; // keep flag to prevent re-trigger
          setVisualQuery(parsed);
        }
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [sql, sources, allFields, sourceSchemas]);

  // Track which side the user is editing
  const handleVisualQueryChange = useCallback((q: VisualQuery) => {
    lastEditedBy.current = "visual";
    setVisualQuery(q);
  }, []);

  const handleSqlChange = useCallback((s: string) => {
    lastEditedBy.current = "sql";
    setSql(s);
  }, []);

  // Build pipeline from visual query
  const buildPipeline = useCallback((): TransformPipeline => {
    const steps: TransformStep[] = [];

    // SELECT (column projection) — applied last, after all other transforms,
    // but we build the step here and append it at the end so filters/group-by
    // can reference any field.
    const hasSelectFields = visualQuery.selectFields.length > 0;

    // WHERE
    if (visualQuery.where.conditions.length > 0) {
      steps.push({
        type: "filter",
        conditions: visualQuery.where.conditions,
        logic: visualQuery.where.logic,
      } as FilterStep);
    }

    // Time range filter (auto-detect datetime field)
    const range = resolveTimeRange(timeRange);
    if (range) {
      const dateField = Object.entries(allFields).find(([, f]) => f.type === "datetime")?.[0];
      if (dateField) {
        steps.push({
          type: "filter",
          conditions: [
            { field: dateField, operator: "gte", value: range.start.toISOString() },
            { field: dateField, operator: "lte", value: range.end.toISOString() },
          ],
          logic: "and",
        } as FilterStep);
      }
    }

    // GROUP BY + VISUALIZE
    if (visualQuery.groupBy.length > 0 || visualQuery.aggregations.length > 0) {
      steps.push({
        type: "group_by",
        groupFields: visualQuery.groupBy,
        aggregations: visualQuery.aggregations,
      } as GroupByStep);
    }

    // HAVING
    if (visualQuery.having.conditions.length > 0) {
      steps.push({
        type: "having",
        conditions: visualQuery.having.conditions,
        logic: visualQuery.having.logic,
      } as HavingStep);
    }

    // ORDER BY
    if (visualQuery.orderBy.length > 0) {
      steps.push({
        type: "sort",
        sorts: visualQuery.orderBy,
      } as SortStep);
    }

    // SELECT (column projection)
    if (hasSelectFields) {
      steps.push({
        type: "select_fields",
        fields: visualQuery.selectFields,
      } as SelectFieldsStep);
    }

    // LIMIT
    steps.push({
      type: "limit",
      count: visualQuery.limit,
    } as LimitStep);

    return { steps };
  }, [visualQuery, timeRange, allFields]);

  // Load source data into DataTable map.
  // `oneShotOverrides` is an optional map of {instanceId -> options} used only
  // for the current invocation — passed in by SourceConfigPopover's "Fetch Live"
  // so the user can try draft params without persisting them to the store.
  const loadSources = useCallback(async (
    live = false,
    oneShotOverrides?: Record<string, Record<string, unknown>>,
  ): Promise<Map<string, DataTable>> => {
    const sourceMap = new Map<string, DataTable>();
    for (const src of sources) {
      if (src.type === "manual") {
        const ds = useManualDatasetStore.getState().getDataset(src.id);
        if (ds) {
          sourceMap.set(src.alias, { fields: ds.fields, rows: ds.records });
        }
      } else if (src.type === "derived") {
        const table = await resolveDerivedDataset(src.id);
        sourceMap.set(src.alias, table);
      } else if (live) {
        // Fetch directly from the connector API and persist the result so
        // widgets reading from chrome.storage see the refreshed data.
        const inst = instances.find((i) => i.instanceId === src.id);
        if (!inst) continue;
        const connector = connectorRegistry.getConnector(inst.typeId);
        if (!connector) continue;
        const cred = connector.manifest.auth.kind !== "none"
          ? await getCredential(inst.instanceId)
          : { connectorInstanceId: inst.instanceId, authKind: "none" as const };
        if (!cred) continue;
        // Prefer one-shot draft options passed from the popover's "Fetch Live"
        // button; fall back to saved instance options. Resolve any date macros
        // (e.g. {{today}}, {{now-7d}}) to ISO strings before handing off to
        // the connector.
        const effectiveOptions = oneShotOverrides?.[inst.instanceId] ?? inst.options;
        const resolvedOptions = resolveConfigMacros(
          effectiveOptions,
          connector.manifest.configSchema,
        );
        const result = await connector.fetch(resolvedOptions, cred);
        if (result.success && result.data) {
          sourceMap.set(src.alias, {
            fields: result.data.fields,
            rows: result.data.records,
          });
          const refreshMs =
            inst.refreshIntervalMs ?? connector.manifest.defaultRefreshIntervalMs ?? 600_000;
          await setStoredData({
            connectorInstanceId: inst.instanceId,
            dataset: { ...result.data, connectorInstanceId: inst.instanceId },
            fetchedAt: Date.now(),
            expiresAt: Date.now() + refreshMs,
            status: "fresh",
            consecutiveErrors: 0,
          });
        } else if (result.error) {
          throw new Error(`${src.displayName}: ${result.error.message}`);
        }
      } else {
        const entry = await getStoredData(src.id);
        if (entry) {
          sourceMap.set(src.alias, {
            fields: entry.dataset.fields,
            rows: entry.dataset.records,
          });
        }
      }
    }
    return sourceMap;
  }, [sources, instances]);

  // Callback handlers for SourceConfigPopover (passed through DatasetSelector).
  // Fetch Live uses a one-shot override — no persisted state, no race with
  // popover close.
  const handleFetchLiveWithDraft = useCallback(
    (instanceId: string, draft: Record<string, unknown>) => {
      runQueryRef.current?.(true, { [instanceId]: draft });
    },
    [],
  );

  const handleSaveDraft = useCallback(
    (instanceId: string, draft: Record<string, unknown>) => {
      useConnectorStore.getState().updateInstance(instanceId, { options: draft });
      if (typeof chrome !== "undefined" && chrome.runtime) {
        chrome.runtime.sendMessage({ type: "REFRESH_CONNECTOR", instanceId });
      }
    },
    [],
  );

  // Run query
  const runQuery = useCallback(async (
    live = false,
    oneShotOverrides?: Record<string, Record<string, unknown>>,
  ) => {
    if (sources.length === 0) return;
    setIsRunning(true);
    setError(null);
    const start = performance.now();

    try {
      const sourceMap = await loadSources(live, oneShotOverrides);
      let data: DataTable;

      if (mode === "sql") {
        data = await executeSqlQuery(sql, sourceMap);
      } else {
        const pipeline = buildPipeline();
        data = executePipeline(sourceMap, pipeline);
      }

      const elapsed = Math.round(performance.now() - start);
      setResult(data);
      setDurationMs(elapsed);

      // Add to history
      addHistoryEntry({
        mode,
        label: mode === "sql" ? sql.slice(0, 80) : summarizeVisualQuery(visualQuery),
        sourceNames: sources.map((s) => s.alias),
        rowCount: data.rows.length,
        durationMs: elapsed,
        sql: mode === "sql" ? sql : undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setResult(null);
      setDurationMs(Math.round(performance.now() - start));
    } finally {
      setIsRunning(false);
    }
  }, [sources, mode, sql, buildPipeline, loadSources, addHistoryEntry, visualQuery]);

  // Keep the ref in sync so popover callbacks can trigger runQuery without
  // being recreated on every dependency change.
  useEffect(() => {
    runQueryRef.current = runQuery;
  }, [runQuery]);

  const handleHistorySelect = useCallback((entry: QueryHistoryEntry) => {
    if (entry.sql) {
      setMode("sql");
      setSql(entry.sql);
    }
  }, []);

  return (
    <>
      <DialogOverlay onClose={onClose} label="Query Workbench" className="fixed inset-0 z-[200] flex">
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

        <div className="relative m-4 flex flex-1 bg-surface-950 border border-surface-700/50 rounded-2xl shadow-2xl overflow-hidden flex-col">
          {/* Top bar */}
          <div className="flex items-center gap-3 px-4 py-3 border-b border-surface-800/50 shrink-0">
            <div className="flex items-center gap-2">
              <Database size={16} className="text-accent-400" />
              <h2 className="text-sm font-medium text-surface-200">Query Workbench</h2>
            </div>

            <div className="flex-1" />

            <DatasetSelector
              sources={sources}
              onChange={setSources}
              onFetchLiveWithDraft={handleFetchLiveWithDraft}
              onSaveDraft={handleSaveDraft}
            />

            <div className="h-5 w-px bg-surface-800/50" />

            <TimeRangePicker value={timeRange} onChange={setTimeRange} />

            {/* Mode toggle */}
            <div className="flex gap-0.5 p-0.5 bg-surface-800 rounded-lg">
              <button
                onClick={() => { lastEditedBy.current = "visual"; setMode("visual"); }}
                className={cn(
                  "flex items-center gap-1 px-2 py-1 text-xs rounded-md transition-colors cursor-pointer",
                  mode === "visual" ? "bg-surface-700 text-surface-100" : "text-surface-400 hover:text-surface-200",
                )}
              >
                <Rows3 size={12} />
                Visual
              </button>
              <button
                onClick={() => { lastEditedBy.current = "sql"; setMode("sql"); }}
                className={cn(
                  "flex items-center gap-1 px-2 py-1 text-xs rounded-md transition-colors cursor-pointer",
                  mode === "sql" ? "bg-surface-700 text-surface-100" : "text-surface-400 hover:text-surface-200",
                )}
              >
                <Code size={12} />
                SQL
              </button>
            </div>

            <button
              onClick={() => runQuery(false)}
              disabled={isRunning || sources.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-green-500/20 text-green-400 hover:bg-green-500/30 rounded-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default"
            >
              {isRunning ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
              Run
            </button>

            {sources.some((s) => s.type === "connector") && (
              <button
                onClick={() => runQuery(true)}
                disabled={isRunning || sources.length === 0}
                title="Fetch live data directly from APIs, bypassing cache"
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-amber-500/20 text-amber-400 hover:bg-amber-500/30 rounded-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default"
              >
                {isRunning ? <Loader2 size={12} className="animate-spin" /> : <Zap size={12} />}
                Fetch Live
              </button>
            )}

            <button onClick={onClose} className="text-surface-500 hover:text-surface-300 cursor-pointer">
              <X size={16} />
            </button>
          </div>

          {/* Main content area — split: query builder / results */}
          <div className="flex-1 flex flex-col min-h-0">
            {/* Query builder */}
            <div className="h-[40%] min-h-[150px] border-b border-surface-800/50 overflow-auto">
              {mode === "visual" ? (
                <VisualQueryBuilder
                  query={visualQuery}
                  onChange={handleVisualQueryChange}
                  fields={allFields}
                  aggregatedFields={aggregatedFields}
                />
              ) : (
                <SqlEditor
                  sql={sql}
                  onChange={handleSqlChange}
                  onRun={runQuery}
                  sources={sources}
                  sourceSchemas={sourceSchemas}
                  validation={sqlValidation}
                />
              )}
            </div>

            {/* Results */}
            <div className="flex-1 min-h-0">
              <QueryResultsPanel
                data={result}
                isLoading={isRunning}
                error={error}
                durationMs={durationMs}
              />
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between px-4 py-2 border-t border-surface-800/50 shrink-0">
            <div className="flex items-center gap-2">
              <ExportMenu data={result} />
              <QueryHistoryPanel entries={historyEntries} onSelect={handleHistorySelect} onClear={clearHistory} />
            </div>
            <div className="flex items-center gap-2">
              {editingDerivedId && (
                <button
                  onClick={() => {
                    useDerivedDatasetStore.getState().updateDataset(editingDerivedId, {
                      sources: sources.map((s) => ({ connectorInstanceId: s.id, alias: s.alias })),
                      mode: mode === "sql" ? "sql" : "pipeline",
                      pipeline: mode === "visual" ? buildPipeline() : undefined,
                      sql: mode === "sql" ? sql : undefined,
                      outputSchema: result?.fields,
                    });
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-accent-300 hover:text-accent-100 bg-accent-500/15 hover:bg-accent-500/25 rounded-lg transition-colors cursor-pointer"
                >
                  <Save size={12} />
                  Update Dataset
                </button>
              )}
              <button
                onClick={() => setShowSave(true)}
                disabled={!result}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-surface-300 hover:text-surface-100 bg-surface-800 hover:bg-surface-750 rounded-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default"
              >
                <Save size={12} />
                Save As
              </button>
            </div>
          </div>
        </div>
      </DialogOverlay>

      {showSave && (
        <SaveQueryDialog
          onClose={() => setShowSave(false)}
          sources={sources}
          pipeline={buildPipeline()}
          sql={mode === "sql" ? sql : undefined}
          mode={mode}
          result={result}
        />
      )}
    </>
  );
}

function summarizeVisualQuery(q: VisualQuery): string {
  const parts: string[] = [];
  if (q.aggregations.length > 0) {
    parts.push(q.aggregations.map((a) => `${a.operation}(${a.sourceField})`).join(", "));
  }
  if (q.groupBy.length > 0) parts.push(`GROUP BY ${q.groupBy.join(", ")}`);
  if (q.where.conditions.length > 0) parts.push(`WHERE (${q.where.conditions.length} conditions)`);
  return parts.join(" | ") || "All data";
}
