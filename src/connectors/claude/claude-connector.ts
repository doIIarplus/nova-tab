import { BaseConnector, intOption } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";

export class ClaudeConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "claude",
    displayName: "Claude AI",
    description: "AI-generated summaries and chat",
    icon: "sparkles",
    auth: { kind: "api_key", label: "Anthropic API Key" },
    configSchema: [
      {
        key: "model",
        label: "Model",
        type: "select",
        default: "claude-haiku-4-5-20251001",
        options: [
          { label: "Claude Haiku 4.5", value: "claude-haiku-4-5-20251001" },
          { label: "Claude Haiku 5.5", value: "claude-haiku-5-5" },
          { label: "Claude Sonnet 5", value: "claude-sonnet-5" },
          { label: "Claude Sonnet 5.5", value: "claude-sonnet-5-5" },
          { label: "Claude Opus 5", value: "claude-opus-5" },
          { label: "Claude Opus 5.5", value: "claude-opus-5-5" },
        ],
      },
      { key: "systemPrompt", label: "System Prompt", type: "text", default: "You are a helpful assistant." },
      { key: "prompt", label: "Prompt", type: "text", default: "Give me a brief daily summary." },
      { key: "maxTokens", label: "Max Tokens", type: "number", default: 1024 },
    ],
    provides: ["ai-response"],
    outputSchema: {
      responseText: { type: "richtext", label: "Response" },
      model: { type: "string", label: "Model" },
      inputTokens: { type: "number", label: "Input Tokens" },
      outputTokens: { type: "number", label: "Output Tokens" },
      generatedAt: { type: "datetime", label: "Generated At" },
    },
    defaultRefreshIntervalMs: 0,
    minRefreshIntervalMs: 0,
  };

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    const model = (typeof options.model === "string" && options.model) || "claude-haiku-4-5-20251001";
    const systemPrompt =
      (typeof options.systemPrompt === "string" && options.systemPrompt.trim()) || "You are a helpful assistant.";
    const prompt =
      (typeof options.prompt === "string" && options.prompt.trim()) || "Give me a brief daily summary.";
    const maxTokens = intOption(options.maxTokens, 1024, 1, 64_000);

    if (!credential.apiKey) {
      return {
        success: false,
        data: this.emptyDataset(),
        error: { code: "AUTH_EXPIRED", message: "API key is not configured" },
        metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
      };
    }

    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": credential.apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          system: systemPrompt,
          messages: [{ role: "user", content: prompt }],
        }),
      });

      if (!res.ok) {
        const retryAfter = Number(res.headers.get("retry-after"));
        return {
          success: false,
          data: this.emptyDataset(),
          error: {
            code:
              res.status === 401 || res.status === 403
                ? "AUTH_EXPIRED"
                : res.status === 429 || res.status === 529
                  ? "RATE_LIMITED"
                  : res.status === 400 || res.status === 404
                    ? "CONFIG_INVALID"
                    : "API_ERROR",
            message:
              res.status === 400 || res.status === 404
                ? `Claude rejected the request (${await readApiError(res)}) — check the model and token settings.`
                : `HTTP ${res.status}: ${res.statusText}`,
            ...(Number.isFinite(retryAfter) && retryAfter > 0 ? { retryAfterMs: retryAfter * 1000 } : {}),
          },
          metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
        };
      }

      const data = (await res.json()) as {
        content?: { type: string; text?: string }[];
        model?: string;
        stop_reason?: string;
        usage?: { input_tokens?: number; output_tokens?: number };
      };

      // Text blocks are contiguous pieces of one reply (citations split them
      // mid-sentence), so concatenate without separators.
      const responseText = (data.content ?? [])
        .filter((c) => c.type === "text" && typeof c.text === "string")
        .map((c) => c.text!)
        .join("");

      return {
        success: true,
        data: {
          schemaVersion: 1,
          connectorTypeId: "claude",
          connectorInstanceId: "",
          fields: this.manifest.outputSchema,
          records: [
            {
              responseText,
              model: data.model ?? model,
              inputTokens: data.usage?.input_tokens ?? null,
              outputTokens: data.usage?.output_tokens ?? null,
              generatedAt: new Date().toISOString(),
            },
          ],
        },
        metadata: { fetchedAt: Date.now(), recordCount: 1, truncated: false },
      };
    } catch (e) {
      return {
        success: false,
        data: this.emptyDataset(),
        error: {
          code: "NETWORK_ERROR",
          message: e instanceof Error ? e.message : "Network error",
        },
        metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
      };
    }
  }

  /**
   * Send a chat turn to the Messages API.
   *
   * - Text blocks are joined without separators (web-search citations split
   *   one reply into many blocks, often mid-sentence).
   * - `stop_reason: "pause_turn"` (a long server-tool turn, e.g. web search)
   *   is continued automatically by resending the conversation with the
   *   partial assistant content appended, up to a few times.
   * - `options.signal` aborts the request (the UI's "stop" button).
   * - HTTP errors throw `Error("Claude API error: <status> — <detail>")`
   *   with `status` / `detail` properties; network errors and aborts are
   *   rethrown unchanged.
   *
   * The caller picks tool versions (e.g. which web_search variant suits the
   * model); they're passed through unchanged.
   */
  async sendChat(
    apiKey: string,
    messages: { role: string; content: string | unknown[] }[],
    options: {
      model?: string;
      systemPrompt?: string;
      maxTokens?: number;
      tools?: { type: string; name: string; [k: string]: unknown }[];
      signal?: AbortSignal;
    },
  ): Promise<{ text: string; inputTokens: number; outputTokens: number; stopReason?: string }> {
    const MAX_CONTINUATIONS = 4;
    const body: Record<string, unknown> = {
      model: options.model ?? "claude-haiku-4-5-20251001",
      max_tokens: options.maxTokens ?? 1024,
      system: options.systemPrompt ?? "You are a helpful assistant on the user's browser new tab page. Be concise.",
      messages,
    };

    if (options.tools && options.tools.length > 0) {
      body.tools = options.tools;
      body.tool_choice = { type: "auto" };
    }

    let conversation = [...messages] as { role: string; content: unknown }[];
    const textParts: string[] = [];
    let inputTokens = 0;
    let outputTokens = 0;
    let stopReason: string | undefined;

    for (let i = 0; i <= MAX_CONTINUATIONS; i++) {
      // Network failures and aborts propagate unchanged, so callers can tell
      // an AbortError (user pressed stop) from "Failed to fetch".
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({ ...body, messages: conversation }),
        signal: options.signal,
      });

      if (!res.ok) {
        const detail = await readApiError(res);
        // Message format is parsed by ChatWidget's friendlyError — keep it.
        throw chatError(`Claude API error: ${res.status} — ${detail}`, res.status, detail);
      }

      const data = (await res.json()) as {
        content?: { type: string; text?: string }[];
        stop_reason?: string;
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      const content = data.content ?? [];
      for (const block of content) {
        if (block.type === "text" && block.text) textParts.push(block.text);
      }
      inputTokens += data.usage?.input_tokens ?? 0;
      outputTokens += data.usage?.output_tokens ?? 0;
      stopReason = data.stop_reason;

      if (stopReason !== "pause_turn" || content.length === 0) break;
      // Let the server-side tool loop finish: resend with the paused turn
      // appended as the assistant message.
      conversation = [...conversation, { role: "assistant", content }];
    }

    return {
      text: textParts.join(""),
      inputTokens,
      outputTokens,
      ...(stopReason ? { stopReason } : {}),
    };
  }

  private emptyDataset(): NormalizedDataSet {
    return {
      schemaVersion: 1,
      connectorTypeId: "claude",
      connectorInstanceId: "",
      fields: this.manifest.outputSchema,
      records: [],
    };
  }
}

export const claudeConnector = new ClaudeConnector();

/** Pull the human-readable message out of an Anthropic error body. */
async function readApiError(res: Response): Promise<string> {
  try {
    const errBody = (await res.json()) as { error?: { message?: string } };
    if (errBody.error?.message) return errBody.error.message;
  } catch {
    /* not JSON */
  }
  return res.statusText || `HTTP ${res.status}`;
}

function chatError(message: string, status?: number, detail?: string): Error & { status?: number; detail?: string } {
  const err = new Error(message) as Error & { status?: number; detail?: string };
  if (status != null) err.status = status;
  if (detail) err.detail = detail;
  return err;
}
