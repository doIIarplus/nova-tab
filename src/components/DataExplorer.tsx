import { useState, useEffect, useCallback, useRef } from "react";
import { DialogOverlay } from "@/components/ui/DialogOverlay.js";
import {
  Database, X, RefreshCw, ChevronRight, AlertCircle, CheckCircle2,
  Clock, Table, List, BarChart3, LineChart, PieChart, Calendar,
  AlignLeft, Code, Loader2,
  Mail, Calendar as CalendarIcon, CheckSquare, Sparkles, BookOpen, Landmark, Globe,
} from "lucide-react";
import { cn } from "@/lib/cn.js";
import { useConnectorStore, getStoredData } from "@/stores/connector-store.js";
import { connectorRegistry } from "@/core/registry/connector-registry.js";
import type { StoredDataEntry, ConnectorInstanceConfig } from "@/core/types/connector.js";
import type { DataTable } from "@/core/types/common.js";
import type { WidgetRenderProps, WidgetConfig } from "@/core/types/widget.js";

import { TableDisplay } from "@/widgets/displays/TableDisplay.js";
import { ListDisplay } from "@/widgets/displays/ListDisplay.js";
import { BarChartDisplay } from "@/widgets/displays/BarChartDisplay.js";
import { LineChartDisplay } from "@/widgets/displays/LineChartDisplay.js";
import { PieChartDisplay } from "@/widgets/displays/PieChartDisplay.js";
import { CalendarView } from "@/widgets/displays/CalendarView.js";
import { Timeline } from "@/widgets/displays/Timeline.js";

// ─── Types ──────────────────────────────────────────────

interface ConnectorData {
  instance: ConnectorInstanceConfig;
  entry: StoredDataEntry | null;
  loading: boolean;
}

type PreviewTab = "raw" | "table" | "list" | "bar" | "line" | "pie" | "calendar" | "timeline";

const previewTabs: { id: PreviewTab; label: string; icon: React.ReactNode }[] = [
  { id: "raw", label: "Raw data", icon: <Code size={14} /> },
  { id: "table", label: "Table", icon: <Table size={14} /> },
  { id: "list", label: "List", icon: <List size={14} /> },
  { id: "bar", label: "Bar chart", icon: <BarChart3 size={14} /> },
  { id: "line", label: "Line chart", icon: <LineChart size={14} /> },
  { id: "pie", label: "Pie chart", icon: <PieChart size={14} /> },
  { id: "calendar", label: "Calendar", icon: <Calendar size={14} /> },
  { id: "timeline", label: "Timeline", icon: <AlignLeft size={14} /> },
];

const connectorIconMap: Record<string, React.ReactNode> = {
  mail: <Mail size={16} />,
  calendar: <CalendarIcon size={16} />,
  "check-square": <CheckSquare size={16} />,
  sparkles: <Sparkles size={16} />,
  "book-open": <BookOpen size={16} />,
  landmark: <Landmark size={16} />,
  globe: <Globe size={16} />,
};

// ─── Main Component ─────────────────────────────────────

export function DataExplorer({ onClose }: { onClose: () => void }) {
  const instances = useConnectorStore((s) => s.instances);
  const [selected, setSelected] = useState<string | null>(null);
  const [connectorData, setConnectorData] = useState<Map<string, ConnectorData>>(new Map());
  const [previewTab, setPreviewTab] = useState<PreviewTab>("raw");

  const loadIdRef = useRef(0);
  const loadAllData = useCallback(async () => {
    // Overlapping loads (storage changes arrive in bursts) must not let an
    // older read land last.
    const loadId = ++loadIdRef.current;
    // Keep showing what we had while reloading instead of flashing spinners.
    setConnectorData((prev) => {
      const next = new Map<string, ConnectorData>();
      for (const inst of instances) {
        const old = prev.get(inst.instanceId);
        next.set(inst.instanceId, { instance: inst, entry: old?.entry ?? null, loading: !old });
      }
      return next;
    });

    const newMap = new Map<string, ConnectorData>();
    for (const inst of instances) {
      const entry = await getStoredData(inst.instanceId);
      newMap.set(inst.instanceId, { instance: inst, entry, loading: false });
    }
    if (loadId === loadIdRef.current) setConnectorData(newMap);
  }, [instances]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  // Listen for storage changes
  useEffect(() => {
    if (typeof chrome === "undefined" || !chrome.storage) return;
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local") return;
      for (const key of Object.keys(changes)) {
        if (key.startsWith("data:")) {
          loadAllData();
          return;
        }
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, [loadAllData]);

  const selectedData = selected ? connectorData.get(selected) : null;
  const selectedTable = selectedData?.entry
    ? { fields: selectedData.entry.dataset.fields, rows: selectedData.entry.dataset.records } as DataTable
    : null;

  const handleRefresh = (instanceId: string) => {
    if (typeof chrome !== "undefined" && chrome.runtime) {
      chrome.runtime.sendMessage({ type: "REFRESH_CONNECTOR", instanceId });
    }
  };

  // Auto-select the first connector, and move off one that was removed.
  useEffect(() => {
    if (selected && instances.some((i) => i.instanceId === selected)) return;
    setSelected(instances[0]?.instanceId ?? null);
  }, [instances, selected]);

  return (
    <DialogOverlay onClose={onClose} label="Data explorer" className="fixed inset-0 z-[200] flex">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      <div className="relative m-4 flex flex-1 bg-surface-950 ring-1 ring-surface-700/50 rounded-xl shadow-2xl shadow-black/60 overflow-hidden">
        {/* Sidebar */}
        <div className="w-[280px] border-r border-surface-800/50 flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 border-b border-surface-800/50">
            <div className="flex items-center gap-2">
              <Database size={16} className="text-accent-400" />
              <h2 className="text-sm font-semibold text-surface-200">Data explorer</h2>
            </div>
            <button onClick={onClose} aria-label="Close data explorer" className="w-8 h-8 flex items-center justify-center rounded-lg text-surface-500 hover:text-surface-200 hover:bg-surface-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40">
              <X size={20} />
            </button>
          </div>

          <div className="flex-1 overflow-auto p-2 space-y-1">
            {instances.length === 0 && (
              <div className="px-2 py-8 text-center">
                <p className="text-sm font-medium text-surface-300">No data sources yet</p>
                <p className="text-xs text-surface-500 mt-1">Add one from Data in the menu.</p>
              </div>
            )}
            {instances.map((inst) => {
              const cd = connectorData.get(inst.instanceId);
              const manifest = connectorRegistry.getConnector(inst.typeId)?.manifest;
              const isSelected = selected === inst.instanceId;
              const hasError = cd?.entry?.status === "error";
              const hasData = (cd?.entry?.dataset.records.length ?? 0) > 0;

              return (
                <button
                  key={inst.instanceId}
                  onClick={() => setSelected(inst.instanceId)}
                  className={cn(
                    "w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left transition-all",
                    isSelected
                      ? "bg-surface-800 border border-surface-700/50"
                      : "hover:bg-surface-800/50 border border-transparent",
                  )}
                >
                  <span className={cn("shrink-0", isSelected ? "text-accent-400" : "text-surface-500")}>
                    {connectorIconMap[manifest?.icon ?? "globe"] ?? <Globe size={16} />}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className={cn("text-sm truncate", isSelected ? "text-surface-100" : "text-surface-300")}>
                      {inst.displayName}
                    </p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-xs text-surface-500">{manifest?.displayName}</span>
                      {cd?.loading ? (
                        <Loader2 size={12} className="text-surface-500 animate-spin" />
                      ) : hasError ? (
                        <AlertCircle size={12} className="text-danger-default" aria-label="Last fetch failed" />
                      ) : hasData ? (
                        <CheckCircle2 size={12} className="text-success-default" aria-label="Has data" />
                      ) : (
                        <Clock size={12} className="text-surface-500" aria-label="Not fetched yet" />
                      )}
                      {hasData && (
                        <span className="text-xs text-surface-500 tabular-nums">
                          {(cd?.entry?.dataset.records.length ?? 0).toLocaleString()} rows
                        </span>
                      )}
                    </div>
                  </div>
                  <ChevronRight size={14} className={cn("shrink-0", isSelected ? "text-surface-400" : "text-surface-700")} />
                </button>
              );
            })}
          </div>
        </div>

        {/* Main content */}
        <div className="flex-1 flex flex-col min-w-0">
          {selectedData ? (
            <>
              {/* Header */}
              <ConnectorHeader data={selectedData} onRefresh={() => handleRefresh(selected!)} />

              {/* Preview tabs */}
              <div className="flex border-b border-surface-800/50 px-4 overflow-x-auto">
                {previewTabs.map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setPreviewTab(tab.id)}
                    className={cn(
                      "flex items-center gap-1.5 px-3 h-9 text-xs font-medium transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500/40",
                      previewTab === tab.id
                        ? "text-accent-400 border-b-2 border-accent-400"
                        : "text-surface-500 hover:text-surface-300",
                    )}
                  >
                    {tab.icon}
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Preview area */}
              <div className="flex-1 overflow-hidden">
                {previewTab === "raw" ? (
                  <RawDataView entry={selectedData.entry} />
                ) : (
                  <WidgetPreview key={selected ?? ""} tab={previewTab} data={selectedTable} fields={Object.keys(selectedTable?.fields ?? {})} />
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-surface-500 text-sm">
              {instances.length > 0 ? "Select a data source" : "Add a data source to explore its data"}
            </div>
          )}
        </div>
      </div>
    </DialogOverlay>
  );
}

// ─── Connector Header ───────────────────────────────────

function ConnectorHeader({ data, onRefresh }: { data: ConnectorData; onRefresh: () => void }) {
  const manifest = connectorRegistry.getConnector(data.instance.typeId)?.manifest;
  const entry = data.entry;
  const hasError = entry?.status === "error";
  const [refreshing, setRefreshing] = useState(false);
  // Stop spinning when new data lands (fetchedAt changes) or after 30s.
  const fetchedAt = entry?.fetchedAt;
  useEffect(() => { setRefreshing(false); }, [fetchedAt]);
  useEffect(() => {
    if (!refreshing) return;
    const t = setTimeout(() => setRefreshing(false), 30_000);
    return () => clearTimeout(t);
  }, [refreshing]);

  return (
    <div className="px-5 py-4 border-b border-surface-800/50">
      <div className="flex items-center justify-between mb-2">
        <div>
          <h3 className="text-base font-medium text-surface-100">{data.instance.displayName}</h3>
          <p className="text-xs text-surface-500 mt-0.5">
            {manifest?.displayName} &middot; {data.instance.typeId}
          </p>
        </div>
        <button
          onClick={() => { setRefreshing(true); onRefresh(); }}
          disabled={refreshing}
          className="flex items-center gap-1.5 px-3 h-8 text-xs font-medium text-surface-200 hover:text-surface-50 bg-surface-800 hover:bg-surface-700 rounded-lg transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
        >
          <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {/* Status chips */}
      <div className="flex items-center gap-2 flex-wrap">
        <StatusChip
          color={hasError ? "danger" : entry ? "success" : "neutral"}
          label={hasError ? "Last fetch failed" : entry ? "Connected" : "No data yet"}
        />
        {entry && (
          <>
            <StatusChip color="info" label={`${entry.dataset.records.length.toLocaleString()} records`} />
            <StatusChip color="neutral" label={`${Object.keys(entry.dataset.fields).length} fields`} />
            <StatusChip
              color="neutral"
              label={`Fetched ${new Date(entry.fetchedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`}
            />
          </>
        )}
        {entry && entry.consecutiveErrors > 1 && (
          <StatusChip color="warning" label={`Failed ${entry.consecutiveErrors} times in a row`} />
        )}
      </div>
      {hasError && entry?.lastError && (
        <div role="alert" className="mt-2 px-3 py-2 rounded-lg bg-danger-muted ring-1 ring-danger-subtle text-xs">
          <p className="text-danger-default">{entry.lastError.message}</p>
          {entry.lastError.detail && entry.lastError.detail !== entry.lastError.message && (
            <details className="mt-1">
              <summary className="cursor-pointer select-none text-surface-400 hover:text-surface-200 w-fit">Details</summary>
              <p className="mt-1 font-mono text-surface-300 break-all">{entry.lastError.detail}</p>
            </details>
          )}
        </div>
      )}

      {/* Schema */}
      {entry && Object.keys(entry.dataset.fields).length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1">
          {Object.entries(entry.dataset.fields).map(([key, desc]) => (
            <span
              key={key}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-800/80 text-xs"
            >
              <span className="text-accent-400 font-mono">{key}</span>
              <span className="text-surface-500">{desc.type}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function StatusChip({ color, label }: { color: "success" | "danger" | "info" | "neutral" | "warning"; label: string }) {
  const styles = {
    success: "bg-success-muted text-success-default ring-success-subtle",
    danger: "bg-danger-muted text-danger-default ring-danger-subtle",
    info: "bg-info-muted text-info-default ring-info-subtle",
    warning: "bg-warning-muted text-warning-default ring-warning-subtle",
    neutral: "bg-surface-800/50 text-surface-300 ring-surface-700/30",
  };
  return (
    <span className={cn("text-xs px-2 py-0.5 rounded-full ring-1 tabular-nums", styles[color])}>
      {label}
    </span>
  );
}

// ─── Raw Data View ──────────────────────────────────────

function RawDataView({ entry }: { entry: StoredDataEntry | null }) {
  const [viewMode, setViewMode] = useState<"json" | "table">("table");

  if (!entry || entry.dataset.records.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-surface-500 text-sm gap-2">
        <Database size={20} className="text-surface-500" />
        <p className="font-medium text-surface-300">No data fetched yet</p>
        <p className="text-xs text-surface-500">Select Refresh to fetch data from this source.</p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-1 px-4 py-2 border-b border-surface-800/30">
        <button
          onClick={() => setViewMode("table")}
          className={cn(
            "px-2.5 py-1 text-xs rounded-md transition-colors",
            viewMode === "table" ? "bg-surface-800 text-surface-200" : "text-surface-500 hover:text-surface-300",
          )}
        >
          Table
        </button>
        <button
          onClick={() => setViewMode("json")}
          className={cn(
            "px-2.5 py-1 text-xs rounded-md transition-colors",
            viewMode === "json" ? "bg-surface-800 text-surface-200" : "text-surface-500 hover:text-surface-300",
          )}
        >
          JSON
        </button>
      </div>

      <div className="flex-1 overflow-auto">
        {viewMode === "json" ? (
          <pre className="p-4 text-xs font-mono text-surface-300 whitespace-pre-wrap">
            {JSON.stringify(entry.dataset, null, 2)}
          </pre>
        ) : (
          <RawTable entry={entry} />
        )}
      </div>
    </div>
  );
}

function RawTable({ entry }: { entry: StoredDataEntry }) {
  const fields = Object.entries(entry.dataset.fields);
  const records = entry.dataset.records;

  return (
    <div className="overflow-auto">
      <table className="w-full text-xs font-mono">
        <thead className="sticky top-0 bg-surface-950/95 backdrop-blur-sm">
          <tr>
            <th className="text-left px-3 py-2 text-surface-400 font-medium border-b border-surface-800 w-8">#</th>
            {fields.map(([key, desc]) => (
              <th key={key} className="text-left px-3 py-2 border-b border-surface-800">
                <span className="text-accent-400">{key}</span>
                <span className="text-surface-500 ml-1 font-normal">({desc.type})</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {records.map((record, i) => (
            <tr key={i} className="hover:bg-surface-800/30 transition-colors">
              <td className="px-3 py-1.5 text-surface-500 border-b border-surface-800/20 tabular-nums">{i + 1}</td>
              {fields.map(([key]) => (
                <td key={key} className="px-3 py-1.5 text-surface-300 border-b border-surface-800/20 max-w-[300px] truncate">
                  {formatRawValue(record[key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function formatRawValue(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

// ─── Widget Preview ─────────────────────────────────────

function WidgetPreview({
  tab,
  data,
  fields,
}: {
  tab: PreviewTab;
  data: DataTable | null;
  fields: string[];
}) {
  const [fieldConfig, setFieldConfig] = useState<Record<string, string>>({});

  if (!data || data.rows.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-surface-500 text-sm">
        No data to preview
      </div>
    );
  }

  const numericFields = fields.filter((f) => {
    const type = data.fields[f]?.type;
    return type === "number" || type === "currency";
  });
  const dateFields = fields.filter((f) => data.fields[f]?.type === "datetime");
  const stringFields = fields.filter((f) => {
    const type = data.fields[f]?.type;
    return type === "string" || type === "richtext";
  });

  const renderProps: WidgetRenderProps = {
    config: {} as WidgetConfig,
    data,
    options: buildOptions(tab, fields, numericFields, dateFields, stringFields, fieldConfig),
    dataStatus: "fresh",
    dimensions: { width: 800, height: 500 },
    isEditing: false,
    onRequestRefresh: () => {},
  };

  const previewComponent = getPreviewComponent(tab, renderProps);
  const configurableFields = getConfigurableFields(tab, fields, numericFields, dateFields, stringFields);

  return (
    <div className="h-full flex">
      {/* Preview */}
      <div className="flex-1 p-4 overflow-hidden">
        <div className="h-full bg-surface-900/50 rounded-xl border border-surface-800/30 p-4 overflow-hidden">
          {previewComponent}
        </div>
      </div>

      {/* Field config sidebar */}
      {configurableFields.length > 0 && (
        <div className="w-[200px] border-l border-surface-800/30 p-3 overflow-auto">
          <p className="text-xs font-medium text-surface-300 mb-2">Field mapping</p>
          {configurableFields.map((cfg) => (
            <div key={cfg.key} className="mb-2">
              <label className="text-xs text-surface-400 mb-0.5 block">{cfg.label}</label>
              <select
                value={fieldConfig[cfg.key] ?? cfg.default}
                onChange={(e) => setFieldConfig((prev) => ({ ...prev, [cfg.key]: e.target.value }))}
                aria-label={cfg.label}
                className="w-full bg-surface-800 border border-surface-700 rounded-md px-2 h-8 text-xs text-surface-100 focus:outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30"
              >
                {cfg.options.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface FieldConfigDef {
  key: string;
  label: string;
  options: string[];
  default: string;
}

function getConfigurableFields(
  tab: PreviewTab,
  fields: string[],
  numericFields: string[],
  dateFields: string[],
  stringFields: string[],
): FieldConfigDef[] {
  switch (tab) {
    case "table":
      return [];
    case "list":
      return [
        { key: "titleField", label: "Title field", options: fields, default: stringFields[0] ?? fields[0] ?? "" },
        { key: "subtitleField", label: "Subtitle", options: ["", ...fields], default: stringFields[1] ?? "" },
        { key: "rightField", label: "Right value", options: ["", ...fields], default: numericFields[0] ?? dateFields[0] ?? "" },
      ];
    case "bar":
      return [
        { key: "xField", label: "X axis", options: fields, default: stringFields[0] ?? fields[0] ?? "" },
        { key: "yField", label: "Y axis", options: numericFields.length > 0 ? numericFields : fields, default: numericFields[0] ?? fields[1] ?? "" },
      ];
    case "line":
      return [
        { key: "xField", label: "X axis", options: fields, default: dateFields[0] ?? fields[0] ?? "" },
        { key: "yField", label: "Y axis", options: numericFields.length > 0 ? numericFields : fields, default: numericFields[0] ?? fields[1] ?? "" },
      ];
    case "pie":
      return [
        { key: "nameField", label: "Name", options: fields, default: stringFields[0] ?? fields[0] ?? "" },
        { key: "valueField", label: "Value", options: numericFields.length > 0 ? numericFields : fields, default: numericFields[0] ?? fields[1] ?? "" },
      ];
    case "calendar":
      return [
        { key: "dateField", label: "Date field", options: dateFields.length > 0 ? dateFields : fields, default: dateFields[0] ?? fields[0] ?? "" },
        { key: "titleField", label: "Title field", options: fields, default: stringFields[0] ?? fields[0] ?? "" },
      ];
    case "timeline":
      return [
        { key: "startField", label: "Date field", options: dateFields.length > 0 ? dateFields : fields, default: dateFields[0] ?? fields[0] ?? "" },
        { key: "titleField", label: "Title field", options: fields, default: stringFields[0] ?? fields[0] ?? "" },
        { key: "categoryField", label: "Category", options: ["", ...fields], default: "" },
      ];
    default:
      return [];
  }
}

function buildOptions(
  tab: PreviewTab,
  fields: string[],
  numericFields: string[],
  dateFields: string[],
  stringFields: string[],
  fieldConfig: Record<string, string>,
): Record<string, unknown> {
  switch (tab) {
    case "table":
      return { columns: fields, striped: true };
    case "list":
      return {
        titleField: fieldConfig.titleField ?? stringFields[0] ?? fields[0],
        subtitleField: fieldConfig.subtitleField || (stringFields[1] ?? undefined),
        rightField: fieldConfig.rightField || (numericFields[0] ?? dateFields[0] ?? undefined),
      };
    case "bar":
      return {
        xField: fieldConfig.xField ?? stringFields[0] ?? fields[0],
        yField: fieldConfig.yField ?? numericFields[0] ?? fields[1],
      };
    case "line":
      return {
        xField: fieldConfig.xField ?? dateFields[0] ?? fields[0],
        yFields: [fieldConfig.yField ?? numericFields[0] ?? fields[1]],
      };
    case "pie":
      return {
        nameField: fieldConfig.nameField ?? stringFields[0] ?? fields[0],
        valueField: fieldConfig.valueField ?? numericFields[0] ?? fields[1],
        showLegend: true,
      };
    case "calendar":
      return {
        dateField: fieldConfig.dateField ?? dateFields[0] ?? fields[0],
        titleField: fieldConfig.titleField ?? stringFields[0] ?? fields[0],
      };
    case "timeline":
      return {
        startField: fieldConfig.startField ?? dateFields[0] ?? fields[0],
        titleField: fieldConfig.titleField ?? stringFields[0] ?? fields[0],
        categoryField: fieldConfig.categoryField || undefined,
      };
    default:
      return {};
  }
}

function getPreviewComponent(tab: PreviewTab, props: WidgetRenderProps): React.ReactNode {
  switch (tab) {
    case "table":
      return <TableDisplay {...props} />;
    case "list":
      return <ListDisplay {...props} />;
    case "bar":
      return <BarChartDisplay {...props} />;
    case "line":
      return <LineChartDisplay {...props} />;
    case "pie":
      return <PieChartDisplay {...props} />;
    case "calendar":
      return <CalendarView {...props} />;
    case "timeline":
      return <Timeline {...props} />;
    default:
      return null;
  }
}
