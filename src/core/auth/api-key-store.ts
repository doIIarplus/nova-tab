const STORAGE_PREFIX = "apikey:";

function getStorage() {
  if (typeof chrome !== "undefined" && chrome.storage) {
    return chrome.storage.local;
  }
  return null;
}

export async function setApiKey(
  service: string,
  key: string,
): Promise<void> {
  const storage = getStorage();
  if (storage) {
    await storage.set({ [STORAGE_PREFIX + service]: key });
  } else {
    localStorage.setItem(STORAGE_PREFIX + service, key);
  }
}

export async function getApiKey(
  service: string,
): Promise<string | null> {
  const storage = getStorage();
  if (storage) {
    const result = await storage.get(STORAGE_PREFIX + service);
    return (result[STORAGE_PREFIX + service] as string) ?? null;
  }
  return localStorage.getItem(STORAGE_PREFIX + service);
}

export async function deleteApiKey(service: string): Promise<void> {
  const storage = getStorage();
  if (storage) {
    await storage.remove(STORAGE_PREFIX + service);
  } else {
    localStorage.removeItem(STORAGE_PREFIX + service);
  }
}

export async function hasApiKey(service: string): Promise<boolean> {
  const key = await getApiKey(service);
  return key !== null && key.length > 0;
}
