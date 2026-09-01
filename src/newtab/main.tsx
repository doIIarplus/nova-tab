import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { migrateSyncToLocal } from "@/core/storage/chrome-storage.js";
import App from "./App.js";
import "../index.css";

// One-time migration: widget and connector stores moved from sync → local to
// avoid the 8KB per-item quota. Runs before React mounts so data is in place
// when Zustand hydrates.
migrateSyncToLocal("nova-tab-widgets");
migrateSyncToLocal("nova-tab-connectors");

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

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
