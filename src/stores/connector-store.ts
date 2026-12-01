import { create } from "zustand";
import { persist } from "zustand/middleware";
import { persistLocalStorage } from "./persist-storage.js";
import type { ConnectorInstanceConfig, StoredDataEntry } from "@/core/types/connector.js";

interface ConnectorStore {
  instances: ConnectorInstanceConfig[];
  addInstance: (config: ConnectorInstanceConfig) => void;
  removeInstance: (instanceId: string) => void;
  updateInstance: (instanceId: string, updates: Partial<ConnectorInstanceConfig>) => void;
  getInstance: (instanceId: string) => ConnectorInstanceConfig | undefined;
}

export const useConnectorStore = create<ConnectorStore>()(
  persist(
    (set, get) => ({
      instances: [],
      addInstance: (config) =>
        set((s) => ({ instances: [...s.instances, config] })),
      removeInstance: (instanceId) =>
        set((s) => ({
          instances: s.instances.filter((i) => i.instanceId !== instanceId),
        })),
      updateInstance: (instanceId, updates) =>
        set((s) => ({
          instances: s.instances.map((i) =>
            i.instanceId === instanceId
              ? { ...i, ...updates, updatedAt: Date.now() }
              : i,
          ),
        })),
      getInstance: (instanceId) =>
        get().instances.find((i) => i.instanceId === instanceId),
    }),
    {
      name: "nova-tab-connectors",
      storage: persistLocalStorage,
    },
  ),
);

const DATA_PREFIX = "data:";

function getStorage() {
  if (typeof chrome !== "undefined" && chrome.storage) {
    return chrome.storage.local;
  }
  return null;
}

export async function getStoredData(
  instanceId: string,
): Promise<StoredDataEntry | null> {
  const storage = getStorage();
  const key = DATA_PREFIX + instanceId;
  if (storage) {
    const result = await storage.get(key);
    return (result[key] as StoredDataEntry) ?? null;
  }
  const raw = localStorage.getItem(key);
  return raw ? (JSON.parse(raw) as StoredDataEntry) : null;
}

export async function setStoredData(
  entry: StoredDataEntry,
): Promise<void> {
  const storage = getStorage();
  const key = DATA_PREFIX + entry.connectorInstanceId;
  if (storage) {
    await storage.set({ [key]: entry });
  } else {
    localStorage.setItem(key, JSON.stringify(entry));
  }
}
