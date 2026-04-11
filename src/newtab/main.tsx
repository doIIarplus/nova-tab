import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { migrateSyncToLocal } from "@/core/storage/chrome-storage.js";
import App from "./App.js";
import "../index.css";

// One-time migration: widget store moved from sync → local to avoid 8KB quota limit.
// Runs before React mounts so data is in place when Zustand hydrates.
migrateSyncToLocal("nova-tab-widgets");

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      retry: 1,
    },
  },
});

// Invalidate widget-data queries when service worker writes new data
if (typeof chrome !== "undefined" && chrome.storage) {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    for (const key of Object.keys(changes)) {
      if (key.startsWith("data:")) {
        queryClient.invalidateQueries({ queryKey: ["widget-data"] });
        break;
      }
    }
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
