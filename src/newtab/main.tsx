import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { migrateSyncToLocal } from "@/core/storage/chrome-storage.js";
import { ErrorBoundary } from "@/components/ErrorBoundary.js";
import { useWidgetStore } from "@/stores/widget-store.js";
import { useConnectorStore } from "@/stores/connector-store.js";
import { enableCrossTabSync } from "@/stores/cross-tab-sync.js";
import App from "./App.js";
import "../index.css";

// Mirror store changes made in other open new tabs, so a stale tab can't
// overwrite them with its old copy.
enableCrossTabSync();

// One-time migration: widget and connector stores moved from sync → local to
// avoid the 8KB per-item quota. The stores start hydrating as soon as they're
// imported, which can race the copy — so once it finishes, re-read both from
// local storage before the UI renders (a cheap no-op once migrated).
const migrations = Promise.all([
  migrateSyncToLocal("nova-tab-widgets"),
  migrateSyncToLocal("nova-tab-connectors"),
])
  .then(() =>
    Promise.all([
      useWidgetStore.persist.rehydrate(),
      useConnectorStore.persist.rehydrate(),
    ]),
  )
  .catch((err) => console.warn("[Nova Tab] Storage migration skipped:", err));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      retry: 1,
    },
  },
});

// Invalidate widget-data queries when the service worker writes new data.
// Scoped per connector instance: only queries reading the changed dataset
// re-run, instead of every data widget on the page.
if (typeof chrome !== "undefined" && chrome.storage) {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    const changedInstances = Object.keys(changes)
      .filter((key) => key.startsWith("data:"))
      .map((key) => key.slice("data:".length));
    if (changedInstances.length === 0) return;
    const changed = new Set(changedInstances);
    queryClient.invalidateQueries({
      predicate: (query) =>
        query.queryKey[0] === "widget-data" &&
        typeof query.queryKey[2] === "string" &&
        changed.has(query.queryKey[2]),
    });
  });
}

void migrations.finally(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ErrorBoundary fallbackLabel="Nova Tab" fullPage>
        <QueryClientProvider client={queryClient}>
          <App />
        </QueryClientProvider>
      </ErrorBoundary>
    </StrictMode>,
  );
});
