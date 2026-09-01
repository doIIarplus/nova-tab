import { BaseConnector } from "@/connectors/base-connector.js";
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
          { label: "Claude Sonnet 5", value: "claude-sonnet-5" },
          { label: "Claude Opus 5", value: "claude-opus-5" },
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
    const model = (options.model as string) ?? "claude-haiku-4-5-20251001";
    const systemPrompt = (options.systemPrompt as string) ?? "You are a helpful assistant.";
    const prompt = (options.prompt as string) ?? "Give me a brief daily summary.";
    const maxTokens = (options.maxTokens as number) ?? 1024;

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
        return {
          success: false,
          data: this.emptyDataset(),
          error: {
            code: res.status === 401 ? "AUTH_EXPIRED" : res.status === 429 ? "RATE_LIMITED" : "API_ERROR",
            message: `HTTP ${res.status}: ${res.statusText}`,
          },
          metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
        };
      }

      const data = (await res.json()) as {
        content: { type: string; text: string }[];
        model: string;
        usage: { input_tokens: number; output_tokens: number };
      };

      const responseText = data.content
        .filter((c) => c.type === "text")
        .map((c) => c.text)
        .join("\n");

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
              model: data.model,
              inputTokens: data.usage.input_tokens,
              outputTokens: data.usage.output_tokens,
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

  async sendChat(
    apiKey: string,
    messages: { role: string; content: string }[],
    options: {
      model?: string;
      systemPrompt?: string;
      maxTokens?: number;
      tools?: { type: string; name: string; [k: string]: unknown }[];
    },
  ): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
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

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      let detail = res.statusText;
      try {
        const errBody = (await res.json()) as { error?: { message?: string } };
        if (errBody.error?.message) detail = errBody.error.message;
      } catch {}
      throw new Error(`Claude API error: ${res.status} — ${detail}`);
    }

    const data = (await res.json()) as {
      content: { type: string; text?: string }[];
      usage: { input_tokens: number; output_tokens: number };
    };

    return {
      text: data.content
        .filter((c) => c.type === "text" && c.text)
        .map((c) => c.text!)
        .join("\n"),
      inputTokens: data.usage.input_tokens,
      outputTokens: data.usage.output_tokens,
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
