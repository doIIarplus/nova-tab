import type { NovaTabExport } from "./schema.js";
import { usePageStore } from "@/stores/page-store.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { useManualDatasetStore } from "@/stores/manual-dataset-store.js";
import { useDerivedDatasetStore } from "@/stores/derived-dataset-store.js";

function getStorage() {
  if (typeof chrome !== "undefined" && chrome.storage) return chrome.storage.local;
  return null;
}

async function readWidgetData(key: string): Promise<unknown | null> {
  const storage = getStorage();
  if (storage) {
    const result = await storage.get(key);
    const raw = result[key] ?? null;
    if (!raw) return null;

    // Decrypt if encrypted
    if (typeof raw === "object" && (raw as any).__encrypted) {
      const { decryptValue } = await import("@/core/crypto/vault.js");
      const plaintext = await decryptValue(raw);
      if (!plaintext) return null;
      try { return JSON.parse(plaintext); } catch { return plaintext; }
    }

    return raw;
  }
  const local = localStorage.getItem(key);
  return local ? JSON.parse(local) : null;
}

export async function exportPage(
  pageId: string,
  options: { includeNotes: boolean },
): Promise<NovaTabExport> {
  const page = usePageStore.getState().pages.find((p) => p.id === pageId);
  if (!page) throw new Error(`Page not found: ${pageId}`);

  const allWidgets = useWidgetStore.getState().widgets;
  const pageWidgets = allWidgets.filter((w) => w.pageId === pageId);

  // Collect all referenced data source IDs
  const manualIds = new Set<string>();
  const derivedIds = new Set<string>();

  for (const widget of pageWidgets) {
    for (const ds of widget.dataSources) {
      if (ds.connectorInstanceId.startsWith("manual-")) {
        manualIds.add(ds.connectorInstanceId);
      } else if (ds.connectorInstanceId.startsWith("derived-")) {
        derivedIds.add(ds.connectorInstanceId);
      }
    }
  }

  // Also check derived dataset sources for transitive manual/derived refs
  const allDerived = useDerivedDatasetStore.getState().datasets;
  for (const id of derivedIds) {
    const dd = allDerived.find((d) => d.id === id);
    if (!dd) continue;
    for (const src of dd.sources) {
      if (src.connectorInstanceId.startsWith("manual-")) {
        manualIds.add(src.connectorInstanceId);
      } else if (src.connectorInstanceId.startsWith("derived-")) {
        derivedIds.add(src.connectorInstanceId);
      }
    }
  }

  // Gather manual datasets
  const allManual = useManualDatasetStore.getState().datasets;
  const manualDatasets = allManual
    .filter((d) => manualIds.has(d.id))
    .map((d) => ({
      _originalId: d.id,
      displayName: d.displayName,
      description: d.description,
      fields: d.fields,
      records: d.records,
    }));

  // Gather derived datasets
  const derivedDatasets = allDerived
    .filter((d) => derivedIds.has(d.id))
    .map((d) => ({
      _originalId: d.id,
      displayName: d.displayName,
      description: d.description,
      mode: d.mode,
      sources: d.sources,
      pipeline: d.pipeline,
      sql: d.sql,
      outputSchema: d.outputSchema,
    }));

  // Gather interactive state
  let interactiveState: Record<string, unknown> | undefined;
  if (options.includeNotes) {
    const noteWidgets = pageWidgets.filter(
      (w) => w.displayTypeId === "notes" || w.displayTypeId === "card-benefits",
    );
    if (noteWidgets.length > 0) {
      interactiveState = {};
      for (const w of noteWidgets) {
        const prefix =
          w.displayTypeId === "notes" ? "widget-notes:" : "widget-benefits:";
        const data = await readWidgetData(prefix + w.instanceId);
        if (data != null) {
          interactiveState[w.instanceId] = data;
        }
      }
      if (Object.keys(interactiveState).length === 0) {
        interactiveState = undefined;
      }
    }
  }

  return {
    _novaTab: true,
    version: 1,
    exportedAt: Date.now(),
    page: { name: page.name },
    widgets: pageWidgets.map((w) => ({
      _origId: w.instanceId,
      title: w.title,
      displayTypeId: w.displayTypeId,
      layout: w.layout,
      dataSources: w.dataSources,
      pipeline: w.pipeline as unknown as NovaTabExport["widgets"][number]["pipeline"],
      displayOptions: w.displayOptions,
      hasInteractiveState: w.hasInteractiveState,
      style: w.style,
    })),
    manualDatasets,
    derivedDatasets: derivedDatasets as NovaTabExport["derivedDatasets"],
    interactiveState,
  };
}

export function downloadExport(data: NovaTabExport, pageName: string): void {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${pageName.replace(/[^a-zA-Z0-9_-]/g, "_")}.nova-tab.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
