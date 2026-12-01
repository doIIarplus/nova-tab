export interface BridgeMessage {
  type: string;
  payload?: unknown;
}

export interface BridgeResponse {
  ok: boolean;
  data?: unknown;
  error?: string;
}

export async function sendMessage(
  message: BridgeMessage,
): Promise<BridgeResponse> {
  if (typeof chrome === "undefined" || !chrome.runtime) {
    console.warn("[Bridge] chrome.runtime not available");
    return { ok: false, error: "chrome.runtime not available" };
  }

  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response: BridgeResponse) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(response ?? { ok: true });
    });
  });
}

export function onMessage(
  handler: (
    message: BridgeMessage,
    sender: chrome.runtime.MessageSender,
  ) => Promise<BridgeResponse> | BridgeResponse | void,
): () => void {
  if (typeof chrome === "undefined" || !chrome.runtime) {
    return () => {};
  }

  const listener = (
    message: BridgeMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: BridgeResponse) => void,
  ) => {
    let result: ReturnType<typeof handler>;
    try {
      result = handler(message, sender);
    } catch (e) {
      sendResponse({ ok: false, error: e instanceof Error ? e.message : "Handler failed" });
      return false;
    }
    if (result instanceof Promise) {
      // Always answer, even when the handler rejects — otherwise the sender
      // waits for a response that never comes.
      result
        .then(sendResponse)
        .catch((e) => sendResponse({ ok: false, error: e instanceof Error ? e.message : "Handler failed" }));
      return true;
    }
    if (result) {
      sendResponse(result);
    }
    return false;
  };

  chrome.runtime.onMessage.addListener(listener);
  return () => chrome.runtime.onMessage.removeListener(listener);
}
