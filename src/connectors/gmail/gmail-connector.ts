import { BaseConnector, intOption, mapWithConcurrency } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";

export class GmailConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "gmail",
    displayName: "Gmail",
    description: "Unread emails, recent messages, label counts",
    icon: "mail",
    auth: {
      kind: "oauth2",
      provider: "google",
      scopes: ["https://www.googleapis.com/auth/gmail.readonly"],
    },
    configSchema: [
      { key: "query", label: "Search Query", type: "text", default: "is:unread" },
      { key: "maxResults", label: "Max Results", type: "number", default: 20 },
    ],
    provides: ["email"],
    outputSchema: {
      id: { type: "string", label: "Message ID" },
      subject: { type: "string", label: "Subject" },
      from: { type: "string", label: "From" },
      snippet: { type: "string", label: "Snippet" },
      date: { type: "datetime", label: "Date" },
      isUnread: { type: "boolean", label: "Unread" },
    },
    defaultRefreshIntervalMs: 300_000,
    minRefreshIntervalMs: 60_000,
  };

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    const query = typeof options.query === "string" ? options.query : "is:unread";
    // Blank / string values from the settings form must not reach the URL
    // as `maxResults=` (Google then returns its default page of 100).
    const maxResults = intOption(options.maxResults, 20, 1, 500);

    try {
      const listUrl = `https://www.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(query)}&maxResults=${maxResults}`;
      const list = await this.fetchJson<{ messages?: { id: string }[] }>(listUrl, {
        headers: { Authorization: `Bearer ${credential.accessToken}` },
      });

      if (!list.ok) {
        return {
          success: false,
          data: this.emptyDataset(),
          error: { code: list.code, message: list.message, ...(list.retryAfterMs ? { retryAfterMs: list.retryAfterMs } : {}) },
          metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
        };
      }

      const messageIds = list.json.messages ?? [];

      // Metadata fetches run 8 at a time: firing all of them at once (up to
      // 500) trips Gmail's per-user rate limit.
      const messages = await mapWithConcurrency(
        messageIds.slice(0, maxResults),
        8,
        async ({ id }) => {
          const msgRes = await fetch(
            `https://www.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=METADATA&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
            { headers: { Authorization: `Bearer ${credential.accessToken}` } },
          );
          if (!msgRes.ok) return null;
          return msgRes.json().catch(() => null);
        },
      );

      const records = messages
        .filter(Boolean)
        .map((msg: any) => {
          const headers = msg.payload?.headers ?? [];
          const getHeader = (name: string) =>
            headers.find((h: any) => h.name === name)?.value ?? "";

          // Gmail's Date header is RFC 2822 — normalize to ISO so datetime
          // sorting/formatting downstream works lexicographically.
          const rawDate = getHeader("Date");
          const parsedDate = new Date(rawDate);
          return {
            id: msg.id as string,
            subject: getHeader("Subject"),
            from: getHeader("From"),
            snippet: (msg.snippet ?? "") as string,
            date: isNaN(parsedDate.getTime()) ? rawDate : parsedDate.toISOString(),
            isUnread: (msg.labelIds ?? []).includes("UNREAD"),
          };
        });

      const dataset: NormalizedDataSet = {
        schemaVersion: 1,
        connectorTypeId: "gmail",
        connectorInstanceId: "",
        fields: this.manifest.outputSchema,
        records,
      };

      return {
        success: true,
        data: dataset,
        metadata: {
          fetchedAt: Date.now(),
          recordCount: records.length,
          truncated: records.length >= maxResults,
        },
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

  private emptyDataset(): NormalizedDataSet {
    return {
      schemaVersion: 1,
      connectorTypeId: "gmail",
      connectorInstanceId: "",
      fields: this.manifest.outputSchema,
      records: [],
    };
  }
}

export const gmailConnector = new GmailConnector();
