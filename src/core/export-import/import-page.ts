import { novaTabExportSchema, type NovaTabExport, type ExportedWidget } from "./schema.js";
import { usePageStore } from "@/stores/page-store.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { useManualDatasetStore } from "@/stores/manual-dataset-store.js";
import { useDerivedDatasetStore } from "@/stores/derived-dataset-store.js";
import { useConnectorStore } from "@/stores/connector-store.js";
import type { WidgetConfig } from "@/core/types/widget.js";
import type { DataFieldDescriptor, NormalizedRecord } from "@/core/types/common.js";
import type { TransformPipeline } from "@/core/types/transform.js";

// Static widget types that need no data sources
const STATIC_TYPES = new Set([
  "clock", "greeting", "quick-links", "chat", "notes",
  "card-benefits", "timer", "stopwatch", "search",
]);

// Known display types
const KNOWN_TYPES = new Set([
  ...STATIC_TYPES,
  "number-card", "table", "list", "bar-chart", "line-chart",
  "pie-chart", "calendar-view", "timeline", "markdown",
  "credit-cards", "accounts", "heatmap", "weather",
  "air-quality", "oura", "stock",
]);

export interface MissingConnector {
  connectorInstanceId: string;
  connectorTypeId: string | null;
}

export interface ImportAnalysis {
  page: { name: string; nameConflict: boolean };
  readyWidgets: ExportedWidget[];
  needsConfigWidgets: { widget: ExportedWidget; missing: MissingConnector[] }[];
  unknownTypeWidgets: ExportedWidget[];
  manualDatasetCount: number;
  manualRowCount: number;
  derivedDatasetCount: number;
  unresolvedDerivedSources: string[];
  hasInteractiveState: boolean;
}

export function validateExportFile(raw: unknown): NovaTabExport | { error: string } {
  const result = novaTabExportSchema.safeParse(raw);
  if (result.success) return result.data;
  if (typeof raw === "object" && raw !== null && "_novaTab" in raw) {
    const obj = raw as Record<string, unknown>;
    if (typeof obj.version === "number" && obj.version > 1) {
      return { error: "This export requires a newer version of Nova Tab" };
    }
  }
  return { error: "Not a valid Nova Tab export file" };
}

export function analyzeImport(file: NovaTabExport): ImportAnalysis {
  const pages = usePageStore.getState().pages;
  const connectors = useConnectorStore.getState().instances;

  const nameConflict = pages.some(
    (p) => p.name.toLowerCase() === file.page.name.toLowerCase(),
  );

  // Collect IDs included in the export
  const includedManualIds = new Set(file.manualDatasets.map((d) => d._originalId));
  const includedDerivedIds = new Set(file.derivedDatasets.map((d) => d._originalId));

  const readyWidgets: ExportedWidget[] = [];
  const needsConfigWidgets: { widget: ExportedWidget; missing: MissingConnector[] }[] = [];
  const unknownTypeWidgets: ExportedWidget[] = [];

  for (const widget of file.widgets) {
    if (!KNOWN_TYPES.has(widget.displayTypeId)) {
      unknownTypeWidgets.push(widget);
      continue;
    }

    if (STATIC_TYPES.has(widget.displayTypeId) || widget.dataSources.length === 0) {
      readyWidgets.push(widget);
      continue;
    }

    const missing: MissingConnector[] = [];
    for (const ds of widget.dataSources) {
      const id = ds.connectorInstanceId;
      // Manual/derived datasets included in export are resolved
      if (includedManualIds.has(id) || includedDerivedIds.has(id)) continue;
      // Check if user has this connector
      const existing = connectors.find((c) => c.instanceId === id);
      if (existing) continue;
      // Try to find the type from any connector with same ID pattern
      const typeGuess = connectors.find((c) => c.instanceId === id)?.typeId ?? null;
      missing.push({ connectorInstanceId: id, connectorTypeId: typeGuess });
    }

    if (missing.length > 0) {
      needsConfigWidgets.push({ widget, missing });
    } else {
      readyWidgets.push(widget);
    }
  }

  // Check derived dataset sources
  const unresolvedDerivedSources: string[] = [];
  for (const dd of file.derivedDatasets) {
    for (const src of dd.sources) {
      const id = src.connectorInstanceId;
      if (includedManualIds.has(id) || includedDerivedIds.has(id)) continue;
      if (connectors.some((c) => c.instanceId === id)) continue;
      unresolvedDerivedSources.push(id);
    }
  }

  return {
    page: { name: file.page.name, nameConflict },
    readyWidgets,
    needsConfigWidgets,
    unknownTypeWidgets,
    manualDatasetCount: file.manualDatasets.length,
    manualRowCount: file.manualDatasets.reduce((sum, d) => sum + d.records.length, 0),
    derivedDatasetCount: file.derivedDatasets.length,
    unresolvedDerivedSources,
    hasInteractiveState: !!file.interactiveState && Object.keys(file.interactiveState).length > 0,
  };
}

function getStorage() {
  if (typeof chrome !== "undefined" && chrome.storage) return chrome.storage.local;
  return null;
}

export async function executeImport(
  file: NovaTabExport,
  pageName: string,
): Promise<string> {
  // 1. Create new page
  const newPageId = usePageStore.getState().addPage(pageName);

  // 2. Import manual datasets and build remap table
  const idRemap = new Map<string, string>();

  for (const md of file.manualDatasets) {
    const newId = useManualDatasetStore.getState().addDataset({
      displayName: md.displayName,
      description: md.description,
      fields: md.fields as Record<string, DataFieldDescriptor>,
      records: md.records as NormalizedRecord[],
    });
    idRemap.set(md._originalId, newId);
  }

  // 3. Import derived datasets
  for (const dd of file.derivedDatasets) {
    const remappedSources = dd.sources.map((src) => ({
      ...src,
      connectorInstanceId: idRemap.get(src.connectorInstanceId) ?? src.connectorInstanceId,
    }));
    const newId = useDerivedDatasetStore.getState().addDataset({
      displayName: dd.displayName,
      description: dd.description,
      mode: dd.mode,
      sources: remappedSources,
      pipeline: dd.pipeline as TransformPipeline | undefined,
      sql: dd.sql,
      outputSchema: dd.outputSchema as Record<string, DataFieldDescriptor> | undefined,
    });
    idRemap.set(dd._originalId, newId);
  }

  // 4. Create widgets with new IDs
  const widgetIdRemap = new Map<string, string>();
  const now = Date.now();

  for (let i = 0; i < file.widgets.length; i++) {
    const w = file.widgets[i]!;
    const newId = `${w.displayTypeId}-${now + i}-${Math.random().toString(36).slice(2, 6)}`;
    widgetIdRemap.set(w._origId, newId);

    const remappedSources = w.dataSources.map((ds) => ({
      ...ds,
      connectorInstanceId: idRemap.get(ds.connectorInstanceId) ?? ds.connectorInstanceId,
    }));

    const newWidget: WidgetConfig = {
      instanceId: newId,
      pageId: newPageId,
      title: w.title,
      displayTypeId: w.displayTypeId,
      layout: w.layout,
      dataSources: remappedSources,
      pipeline: w.pipeline as unknown as WidgetConfig["pipeline"],
      displayOptions: w.displayOptions,
      hasInteractiveState: w.hasInteractiveState,
      style: w.style,
      createdAt: now,
      updatedAt: now,
    };

    useWidgetStore.getState().addWidget(newWidget);
  }

  // 5. Restore interactive state
  if (file.interactiveState) {
    const storage = getStorage();
    for (const [origId, data] of Object.entries(file.interactiveState)) {
      const newId = widgetIdRemap.get(origId);
      if (!newId || data == null) continue;

      // Determine the prefix from the original widget's display type
      const origWidget = file.widgets.find((w) => w._origId === origId);
      if (!origWidget) continue;
      const prefix = origWidget.displayTypeId === "notes" ? "widget-notes:" : "widget-benefits:";
      const key = prefix + newId;

      if (storage) {
        // Encrypt if vault is enabled
        const { encryptValue } = await import("@/core/crypto/vault.js");
        const plaintext = typeof data === "string" ? data : JSON.stringify(data);
        const value = await encryptValue(plaintext);
        // encryptValue hands back the plaintext string when no vault is set
        // up. Structured state (card benefits) must then be stored as the
        // object itself — readers only JSON.parse *encrypted* values, so a
        // JSON string would load as garbage.
        const toStore = typeof value === "string" && typeof data !== "string" ? data : value;
        await storage.set({ [key]: toStore });
      } else {
        localStorage.setItem(key, JSON.stringify(data));
      }
    }
  }

  return newPageId;
}
