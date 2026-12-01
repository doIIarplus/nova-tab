import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { Database, X, Play, Code, Rows3, Loader2, Save, Zap, FilePlus2 } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import { getStoredData, setStoredData, useConnectorStore } from "@/stores/connector-store.js";
import { useDerivedDatasetStore } from "@/stores/derived-dataset-store.js";
import { useManualDatasetStore } from "@/stores/manual-dataset-store.js";
import { useToastStore } from "@/stores/toast-store.js";
import { resolveDerivedDataset } from "@/core/pipeline/derived-resolver.js";
import { executePipeline } from "@/core/pipeline/engine.js";
import { executeSqlQuery } from "@/core/pipeline/sql-engine.js";
import { connectorRegistry } from "@/core/registry/connector-registry.js";
import { getCredential } from "@/core/auth/token-cache.js";
import { resolveConfigMacros } from "@/core/connector-config-resolver.js";
import type { DataTable, DataFieldDescriptor } from "@/core/types/common.js";
import type { TransformPipeline, TransformStep, FilterStep, SortStep, GroupByStep, HavingStep, LimitStep, SelectFieldsStep } from "@/core/types/transform.js";
import { visualQueryToSql, validateSql, sqlToVisualQuery, pipelineToVisualQuery, type SqlValidation } from "./query-sync.js";

import { DatasetSelector, type SelectedSource } from "./DatasetSelector.js";
import { TimeRangePicker, timeRangeToConditions, type TimeRange } from "./TimeRangePicker.js";
import { VisualQueryBuilder, emptyVisualQuery, type VisualQuery } from "./VisualQueryBuilder.js";
import { SqlEditor } from "./SqlEditor.js";
import { QueryResultsPanel } from "./QueryResultsPanel.js";
import { SaveQueryDialog } from "./SaveQueryDialog.js";
import { QueryHistoryPanel, useQueryHistory, type QueryHistoryEntry } from "./QueryHistory.js";
import { ExportMenu } from "./ExportMenu.js";
import { EscapeLayerContext, createEscapeLayerStack } from "./escape-layer.js";

type Mode = "visual" | "sql";

const FOCUS_RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

// ─── Draft persistence ─────────────────────────────────
// A per-browser convenience (not shared state): the in-progress query survives
// closing the workbench, so an accidental Escape doesn't throw work away.

const DRAFT_KEY = "nova-tab-workbench-draft";

interface WorkbenchDraft {
  mode: Mode;
  sources: SelectedSource[];
  timeRange: TimeRange;
  visualQuery: VisualQuery;
  sql: string;
}

function readDraft(): WorkbenchDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as WorkbenchDraft;
    // Drop sources that were deleted since the draft was written.
    const exists = (s: SelectedSource) =>
      s.type === "manual"
        ? useManualDatasetStore.getState().datasets.some((d) => d.id === s.id)
        : s.type === "derived"
          ? useDerivedDatasetStore.getState().datasets.some((d) => d.id === s.id)
          : useConnectorStore.getState().instances.some((i) => i.instanceId === s.id);
    return { ...d, sources: Array.isArray(d.sources) ? d.sources.filter(exists) : [] };
  } catch {
    return null;
  }
}

function writeDraft(draft: WorkbenchDraft | null) {
  try {
    if (draft) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else localStorage.removeItem(DRAFT_KEY);
  } catch {
    // storage unavailable — the draft just won't survive closing
  }
}

export function QueryWorkbench({ onClose, initialDerivedId }: { onClose: () => void; initialDerivedId?: string }) {
  const [initialDraft] = useState(() => (initialDerivedId ? null : readDraft()));
  const [mode, setMode] = useState<Mode>(initialDraft?.mode ?? "visual");
  const [sources, setSources] = useState<SelectedSource[]>(initialDraft?.sources ?? []);
  const [timeRange, setTimeRange] = useState<TimeRange>(initialDraft?.timeRange ?? { preset: "all" });
  const [visualQuery, setVisualQuery] = useState<VisualQuery>(initialDraft?.visualQuery ?? emptyVisualQuery());
  const [sql, setSql] = useState(initialDraft?.sql ?? "");

  const [result, setResult] = useState<DataTable | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);

  const [showSave, setShowSave] = useState(false);
  const [sqlValidation, setSqlValidation] = useState<SqlValidation | null>(null);
  /** Set when the SQL is valid but has no visual equivalent. */
  const [sqlNotVisual, setSqlNotVisual] = useState(false);
  const [loadNotice, setLoadNotice] = useState<string | null>(null);
  const [pickerSignal, setPickerSignal] = useState(0);
  const addToast = useToastStore((s) => s.addToast);
  const lastEditedBy = useRef<"visual" | "sql">(initialDraft?.mode === "sql" ? "sql" : "visual");
  // Ref to the latest runQuery so callbacks defined before it can invoke it
  // without re-declaring callbacks whenever runQuery changes.
  const runQueryRef = useRef<
    ((live?: boolean, overrides?: Record<string, Record<string, unknown>>) => Promise<void>) | null
  >(null);
  // Monotonic id so a slow run can't overwrite the result of a newer one.
  const runIdRef = useRef(0);
  const { entries: historyEntries, addEntry: addHistoryEntry, clearHistory } = useQueryHistory();

  // Escape closes the top-most popover first, then the save dialog, and only
  // then the workbench itself (see escape-layer.ts).
  const escapeStack = useMemo(createEscapeLayerStack, []);
  const showSaveRef = useRef(showSave);
  showSaveRef.current = showSave;
  const handleOverlayClose = useCallback(() => {
    if (escapeStack.closeTop()) return;
    if (showSaveRef.current) {
      // The save dialog's own overlay also sees this Escape and closes itself.
      setShowSave(false);
      return;
    }
    onClose();
  }, [escapeStack, onClose]);

  // Persist the in-progress query (not when editing a saved query).
  useEffect(() => {
    if (initialDerivedId) return;
    writeDraft({ mode, sources, timeRange, visualQuery, sql });
  }, [initialDerivedId, mode, sources, timeRange, visualQuery, sql]);

  // Load derived dataset for editing
  const [editingDerivedId] = useState<string | undefined>(initialDerivedId);
  const editingDataset = useDerivedDatasetStore((s) =>
    editingDerivedId ? s.datasets.find((d) => d.id === editingDerivedId) : undefined,
  );
  useEffect(() => {
    if (!initialDerivedId) return;
    const ds = useDerivedDatasetStore.getState().datasets.find((d) => d.id === initialDerivedId);
    if (!ds) {
      setLoadNotice("That saved query no longer exists. You can build a new one here.");
      return;
    }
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
      // Rebuild the builder from the saved pipeline. Without this the builder
      // opened empty and "Update saved query" overwrote the pipeline with it.
      const restored = pipelineToVisualQuery(ds.pipeline);
      lastEditedBy.current = "visual";
      setMode("visual");
      if (restored) {
        setVisualQuery(restored.query);
        if (restored.timeRange) setTimeRange(restored.timeRange);
      } else {
        setLoadNotice(
          "This saved query uses steps the visual builder can't show. Updating it from here will replace them.",
        );
      }
    }
  }, [initialDerivedId]);

  // Load source schemas
  const [sourceSchemas, setSourceSchemas] = useState<Map<string, Record<string, DataFieldDescriptor>>>(new Map());
  const instances = useConnectorStore((s) => s.instances);
  const derivedDatasets = useDerivedDatasetStore((s) => s.datasets);
  const manualDatasets = useManualDatasetStore((s) => s.datasets);
  const [schemaVersion, setSchemaVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function loadSchemas() {
      const schemas = new Map<string, Record<string, DataFieldDescriptor>>();
      for (const src of sources) {
        if (src.type === "manual") {
          const ds = manualDatasets.find((d) => d.id === src.id);
          schemas.set(src.id, ds?.fields ?? {});
        } else if (src.type === "derived") {
          const ds = derivedDatasets.find((d) => d.id === src.id);
          schemas.set(src.id, ds?.outputSchema ?? {});
        } else {
          const entry = await getStoredData(src.id);
          // An empty schema (never fetched) renders "no columns yet" instead
          // of an endless "Loading columns…".
          schemas.set(src.id, entry?.dataset.fields ?? {});
        }
      }
      if (!cancelled) setSourceSchemas(schemas);
    }
    loadSchemas();
    return () => { cancelled = true; };
  }, [sources, derivedDatasets, manualDatasets, schemaVersion]);

  // Combined fields from all sources (for visual builder)
  const allFields = useMemo(() => {
    const combined: Record<string, DataFieldDescriptor> = {};
    for (const [, schema] of sourceSchemas) {
      Object.assign(combined, schema);
    }
    return combined;
  }, [sourceSchemas]);

  // The datetime field the time-range filter applies to (null = none exists).
  const dateField = useMemo(() => {
    if (sources.length === 0) return undefined;
    return Object.entries(allFields).find(([, f]) => f.type === "datetime")?.[0] ?? null;
  }, [allFields, sources.length]);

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
    setSqlNotVisual(false);
  }, [visualQuery, sources]);

  // ─── SQL → Visual sync (debounced) ──────────────────
  // When SQL changes (and user was editing SQL side), validate + attempt parse back
  useEffect(() => {
    if (lastEditedBy.current !== "sql") return;
    const trimmed = sql.trim();
    if (!trimmed) {
      setSqlValidation(null);
      setSqlNotVisual(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      const aliases = sources.map((s) => s.alias);
      // Build alias → column keys map for column validation
      const sourceColumns: Record<string, string[]> = {};
      for (const src of sources) {
        const schema = sourceSchemas.get(src.id);
        if (schema && Object.keys(schema).length > 0) sourceColumns[src.alias] = Object.keys(schema);
      }
      const result = await validateSql(trimmed, aliases, sourceColumns);
      // A newer keystroke superseded this validation while the parser loaded.
      if (cancelled) return;
      setSqlValidation(result);

      if (result.valid) {
        const parsed = sqlToVisualQuery(trimmed, Object.keys(allFields));
        setSqlNotVisual(!parsed);
        if (parsed) {
          lastEditedBy.current = "sql"; // keep flag to prevent re-trigger
          setVisualQuery(parsed);
        }
      }
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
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

    // WHERE
    if (visualQuery.where.conditions.length > 0) {
      steps.push({
        type: "filter",
        conditions: visualQuery.where.conditions,
        logic: visualQuery.where.logic,
      } as FilterStep);
    }

    // Time range filter. Relative presets are written as date macros so a
    // saved widget/dataset keeps a rolling window.
    if (dateField) {
      const conditions = timeRangeToConditions(timeRange, dateField);
      if (conditions.length > 0) {
        steps.push({ type: "filter", conditions, logic: "and" } as FilterStep);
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

    // SELECT (column projection) — after the other steps so filters and
    // group-by can reference any field.
    if (visualQuery.selectFields.length > 0) {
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
  }, [visualQuery, timeRange, dateField]);

  // Load source data into DataTable map.
  // `oneShotOverrides` is an optional map of {instanceId -> options} used only
  // for the current invocation — passed in by SourceConfigPopover's "Try live"
  // so the user can try draft params without persisting them to the store.
  const loadSources = useCallback(async (
    live = false,
    oneShotOverrides?: Record<string, Record<string, unknown>>,
  ): Promise<Map<string, DataTable>> => {
    const sourceMap = new Map<string, DataTable>();
    for (const src of sources) {
      if (src.type === "manual") {
        const ds = useManualDatasetStore.getState().getDataset(src.id);
        if (!ds) throw new Error(`The table "${src.displayName}" was deleted. Remove it from the sources.`);
        sourceMap.set(src.alias, { fields: ds.fields, rows: ds.records });
      } else if (src.type === "derived") {
        const table = await resolveDerivedDataset(src.id);
        sourceMap.set(src.alias, table);
      } else if (live) {
        // Fetch directly from the connector API and persist the result so
        // widgets reading from chrome.storage see the refreshed data.
        const inst = instances.find((i) => i.instanceId === src.id);
        if (!inst) throw new Error(`"${src.displayName}" was removed. Remove it from the sources.`);
        const connector = connectorRegistry.getConnector(inst.typeId);
        if (!connector) throw new Error(`The connector for "${src.displayName}" isn't available.`);
        const cred = connector.manifest.auth.kind !== "none"
          ? await getCredential(inst.instanceId)
          : { connectorInstanceId: inst.instanceId, authKind: "none" as const };
        if (!cred) {
          throw new Error(`"${src.displayName}" isn't signed in. Reconnect it from Data sources, then retry.`);
        }
        // Prefer one-shot draft options passed from the popover's "Try live"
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
          // Only persist results fetched with the *saved* options — a draft
          // "Try live" shouldn't overwrite what widgets show.
          if (!oneShotOverrides?.[inst.instanceId]) {
            const refreshMs =
              inst.refreshIntervalMs || connector.manifest.defaultRefreshIntervalMs || 600_000;
            await setStoredData({
              connectorInstanceId: inst.instanceId,
              dataset: { ...result.data, connectorInstanceId: inst.instanceId },
              fetchedAt: Date.now(),
              expiresAt: Date.now() + refreshMs,
              status: "fresh",
              consecutiveErrors: 0,
            });
          }
        } else {
          throw new Error(
            `Couldn't fetch "${src.displayName}": ${result.error?.message ?? "the API returned no data"}.`,
          );
        }
      } else {
        const entry = await getStoredData(src.id);
        if (entry) {
          sourceMap.set(src.alias, {
            fields: entry.dataset.fields,
            rows: entry.dataset.records,
          });
        } else {
          // No cached data yet: an empty table keeps SQL table references
          // resolvable instead of failing with "Unknown table".
          sourceMap.set(src.alias, { fields: {}, rows: [] });
        }
      }
    }
    return sourceMap;
  }, [sources, instances]);

  // Callback handlers for SourceConfigPopover (passed through DatasetSelector).
  // Try live uses a one-shot override — no persisted state, no race with
  // popover close.
  const handleFetchLiveWithDraft = useCallback(
    (instanceId: string, draft: Record<string, unknown>) => {
      runQueryRef.current?.(true, { [instanceId]: draft });
    },
    [],
  );

  const handleSaveDraft = useCallback(
    (instanceId: string, draft: Record<string, unknown>) => {
      const store = useConnectorStore.getState();
      store.updateInstance(instanceId, { options: draft });
      const inst = store.getInstance(instanceId);
      if (typeof chrome !== "undefined" && chrome.runtime) {
        // Pass the updated config: the persisted copy may not have flushed
        // yet, and the worker would refetch with the old parameters.
        chrome.runtime.sendMessage({
          type: "REFRESH_CONNECTOR",
          instanceId,
          config: inst ? { ...inst, options: draft } : undefined,
        });
      }
      addToast(`Saved parameters for ${inst?.displayName ?? "the source"} — refreshing`, "success");
    },
    [addToast],
  );

  // Run query
  const runQuery = useCallback(async (
    live = false,
    oneShotOverrides?: Record<string, Record<string, unknown>>,
  ) => {
    if (sources.length === 0) {
      setPickerSignal((n) => n + 1);
      return;
    }
    const runId = ++runIdRef.current;
    setIsRunning(true);
    setError(null);
    const start = performance.now();

    try {
      const sourceMap = await loadSources(live, oneShotOverrides);
      let data: DataTable;

      if (mode === "sql") {
        if (!sql.trim()) throw new Error("Write a SELECT query first.");
        data = await executeSqlQuery(sql, sourceMap);
      } else {
        const pipeline = buildPipeline();
        data = executePipeline(sourceMap, pipeline);
      }
      if (runId !== runIdRef.current) return;

      const elapsed = Math.round(performance.now() - start);
      setResult(data);
      setDurationMs(elapsed);

      // Live data changes column lists; refresh schemas.
      if (live) setSchemaVersion((v) => v + 1);

      // Add to history
      addHistoryEntry({
        mode,
        label: mode === "sql" ? sql.replace(/\s+/g, " ").slice(0, 80) : summarizeVisualQuery(visualQuery),
        sourceNames: sources.map((s) => s.alias),
        rowCount: data.rows.length,
        durationMs: elapsed,
        sql: mode === "sql" ? sql : undefined,
        visualQuery: mode === "visual" ? visualQuery : undefined,
      });
    } catch (err) {
      if (runId !== runIdRef.current) return;
      setError(err instanceof Error ? err.message : String(err));
      setResult(null);
      setDurationMs(Math.round(performance.now() - start));
    } finally {
      if (runId === runIdRef.current) setIsRunning(false);
    }
  }, [sources, mode, sql, buildPipeline, loadSources, addHistoryEntry, visualQuery]);

  // Keep the ref in sync so popover callbacks can trigger runQuery without
  // being recreated on every dependency change.
  useEffect(() => {
    runQueryRef.current = runQuery;
  }, [runQuery]);

  const handleHistorySelect = useCallback((entry: QueryHistoryEntry) => {
    if (entry.mode === "sql" && entry.sql) {
      lastEditedBy.current = "sql";
      setMode("sql");
      setSql(entry.sql);
    } else if (entry.visualQuery) {
      lastEditedBy.current = "visual";
      setMode("visual");
      setVisualQuery(entry.visualQuery);
    }
  }, []);

  const handleUpdateDataset = () => {
    if (!editingDerivedId) return;
    useDerivedDatasetStore.getState().updateDataset(editingDerivedId, {
      sources: sources.map((s) => ({ connectorInstanceId: s.id, alias: s.alias })),
      mode: mode === "sql" ? "sql" : "pipeline",
      pipeline: mode === "visual" ? buildPipeline() : undefined,
      sql: mode === "sql" ? sql : undefined,
      // Keep the known schema when the query hasn't been run this session —
      // wiping it left widgets on this dataset with no fields to pick.
      ...(result ? { outputSchema: result.fields } : {}),
    });
    setLoadNotice(null);
    addToast(`Updated ${editingDataset?.displayName ?? "saved query"}`, "success");
  };

  const handleNewQuery = () => {
    runIdRef.current++;
    lastEditedBy.current = "visual";
    setMode("visual");
    setSources([]);
    setTimeRange({ preset: "all" });
    setVisualQuery(emptyVisualQuery());
    setSql("");
    setSqlValidation(null);
    setSqlNotVisual(false);
    setResult(null);
    setError(null);
    setDurationMs(null);
    setIsRunning(false);
  };

  const hasWork = sources.length > 0 || sql.trim() !== "" || result !== null;

  const visualNotice =
    loadNotice ??
    (mode === "visual" && sqlNotVisual
      ? "Your SQL uses features the visual builder can't show. Editing here will replace that SQL."
      : mode === "visual" && sqlValidation && !sqlValidation.valid && lastEditedBy.current === "sql"
        ? "The SQL has errors, so the builder shows the last version that parsed."
        : null);

  return (
    <EscapeLayerContext.Provider value={escapeStack}>
      <DialogOverlay onClose={handleOverlayClose} label="Query workbench" className="fixed inset-0 z-[200] flex">
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

        <div
          className="relative m-4 flex flex-1 bg-surface-950 ring-1 ring-surface-700/50 rounded-xl shadow-2xl shadow-black/60 overflow-hidden flex-col"
          onKeyDown={(e) => {
            // Ctrl/Cmd+Enter runs from anywhere in the workbench.
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !e.defaultPrevented) {
              e.preventDefault();
              void runQuery(false);
            }
          }}
        >
          {/* Top bar */}
          <div className="flex items-center gap-2 px-4 py-3 border-b border-surface-800/50 shrink-0 flex-wrap">
            <div className="flex items-center gap-2 min-w-0 mr-auto">
              <Database size={20} className="text-accent-400 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-surface-50 leading-tight">Query workbench</h2>
                {editingDataset && (
                  <p className="text-xs text-surface-400 truncate">Editing {editingDataset.displayName}</p>
                )}
              </div>
            </div>

            <DatasetSelector
              sources={sources}
              onChange={setSources}
              onFetchLiveWithDraft={handleFetchLiveWithDraft}
              onSaveDraft={handleSaveDraft}
              pickerOpenSignal={pickerSignal}
            />

            <div className="h-5 w-px bg-surface-800" aria-hidden="true" />

            <TimeRangePicker
              value={timeRange}
              onChange={setTimeRange}
              dateField={dateField}
              disabledReason={mode === "sql" ? "Time range applies to visual queries — add a WHERE clause in SQL" : undefined}
            />

            {/* Mode toggle */}
            <div className="flex gap-0.5 p-0.5 bg-surface-800 rounded-lg" role="group" aria-label="Query mode">
              <button
                onClick={() => { lastEditedBy.current = "visual"; setMode("visual"); }}
                aria-pressed={mode === "visual"}
                className={cn(
                  "flex items-center gap-1 px-2 h-7 text-xs rounded-md transition-colors cursor-pointer",
                  FOCUS_RING,
                  mode === "visual" ? "bg-surface-700 text-surface-50 font-medium" : "text-surface-400 hover:text-surface-200",
                )}
              >
                <Rows3 size={14} />
                Visual
              </button>
              <button
                onClick={() => { lastEditedBy.current = "sql"; setMode("sql"); }}
                aria-pressed={mode === "sql"}
                className={cn(
                  "flex items-center gap-1 px-2 h-7 text-xs rounded-md transition-colors cursor-pointer",
                  FOCUS_RING,
                  mode === "sql" ? "bg-surface-700 text-surface-50 font-medium" : "text-surface-400 hover:text-surface-200",
                )}
              >
                <Code size={14} />
                SQL
              </button>
            </div>

            <button
              onClick={() => runQuery(false)}
              disabled={isRunning || sources.length === 0}
              title={sources.length === 0 ? "Choose data first" : `Run on cached data (${isMac ? "⌘" : "Ctrl"}+Enter)`}
              className={cn(
                "flex items-center gap-1.5 px-3 h-8 text-xs font-medium bg-success-muted text-success-default hover:bg-success-default/25 rounded-lg transition-colors cursor-pointer",
                "disabled:opacity-50 disabled:cursor-not-allowed",
                FOCUS_RING,
              )}
            >
              {isRunning ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
              Run
            </button>

            {sources.some((s) => s.type === "connector") && (
              <button
                onClick={() => runQuery(true)}
                disabled={isRunning}
                title="Fetch fresh data from the APIs, then run. Also updates the cached data widgets use."
                className={cn(
                  "flex items-center gap-1.5 px-3 h-8 text-xs font-medium bg-warning-muted text-warning-default hover:bg-warning-default/25 rounded-lg transition-colors cursor-pointer",
                  "disabled:opacity-50 disabled:cursor-not-allowed",
                  FOCUS_RING,
                )}
              >
                {isRunning ? <Loader2 size={14} className="animate-spin" /> : <Zap size={14} />}
                Fetch live
              </button>
            )}

            <button
              onClick={onClose}
              aria-label="Close query workbench"
              title={!editingDerivedId && hasWork ? "Close — your query is kept for next time" : "Close"}
              className={cn("w-8 h-8 flex items-center justify-center rounded-lg text-surface-500 hover:text-surface-200 hover:bg-surface-800 transition-colors cursor-pointer", FOCUS_RING)}
            >
              <X size={20} />
            </button>
          </div>

          {/* Main content area — split: query builder / results */}
          <div className="flex-1 flex flex-col min-h-0">
            {/* Query builder */}
            <div className="h-[40%] min-h-[160px] border-b border-surface-800/50 overflow-auto">
              {mode === "visual" ? (
                <VisualQueryBuilder
                  query={visualQuery}
                  onChange={handleVisualQueryChange}
                  fields={allFields}
                  aggregatedFields={aggregatedFields}
                  notice={visualNotice}
                  noSources={sources.length === 0}
                  onChooseData={() => setPickerSignal((n) => n + 1)}
                />
              ) : (
                <SqlEditor
                  sql={sql}
                  onChange={handleSqlChange}
                  onRun={() => runQuery(false)}
                  sources={sources}
                  sourceSchemas={sourceSchemas}
                  validation={sqlValidation}
                  isRunning={isRunning}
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
                noSources={sources.length === 0}
                onRun={() => runQuery(false)}
              />
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-2 px-4 py-2 border-t border-surface-800/50 shrink-0">
            <div className="flex items-center gap-1">
              <ExportMenu data={result} />
              <QueryHistoryPanel entries={historyEntries} onSelect={handleHistorySelect} onClear={clearHistory} />
            </div>
            <div className="flex items-center gap-2">
              {!editingDerivedId && hasWork && (
                <button
                  onClick={handleNewQuery}
                  className={cn("flex items-center gap-1.5 px-2 h-8 text-xs text-surface-300 hover:text-surface-100 hover:bg-surface-800 rounded-lg transition-colors cursor-pointer", FOCUS_RING)}
                >
                  <FilePlus2 size={14} />
                  New query
                </button>
              )}
              {editingDerivedId && editingDataset && (
                <button
                  onClick={handleUpdateDataset}
                  disabled={isRunning || sources.length === 0}
                  title={`Overwrite "${editingDataset.displayName}" with this query`}
                  className={cn(
                    "flex items-center gap-1.5 px-3 h-8 text-xs font-medium text-white bg-accent-500 hover:bg-accent-400 active:bg-accent-600 rounded-lg transition-colors cursor-pointer",
                    "disabled:opacity-50 disabled:cursor-not-allowed",
                    FOCUS_RING,
                  )}
                >
                  <Save size={14} />
                  Update saved query
                </button>
              )}
              <button
                onClick={() => setShowSave(true)}
                disabled={!result}
                title={result ? "Add as a widget or save as a reusable query" : "Run the query first"}
                className={cn(
                  "flex items-center gap-1.5 px-3 h-8 text-xs font-medium text-surface-100 bg-surface-800 hover:bg-surface-700 rounded-lg transition-colors cursor-pointer",
                  "disabled:opacity-50 disabled:cursor-not-allowed",
                  FOCUS_RING,
                )}
              >
                <Save size={14} />
                {editingDerivedId ? "Save as new…" : "Save…"}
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
    </EscapeLayerContext.Provider>
  );
}

function summarizeVisualQuery(q: VisualQuery): string {
  const parts: string[] = [];
  if (q.aggregations.length > 0) {
    parts.push(q.aggregations.map((a) => `${a.operation}(${a.sourceField})`).join(", "));
  }
  if (q.groupBy.length > 0) parts.push(`by ${q.groupBy.join(", ")}`);
  if (q.where.conditions.length > 0) parts.push(`${q.where.conditions.length} filter${q.where.conditions.length === 1 ? "" : "s"}`);
  return parts.join(" · ") || "All rows";
}
