import { BaseConnector } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";

function extractPropertyValue(prop: any): string | number | boolean | null {
  if (!prop) return null;
  switch (prop.type) {
    case "title":
      return prop.title?.[0]?.plain_text ?? "";
    case "rich_text":
      return prop.rich_text?.[0]?.plain_text ?? "";
    case "number":
      return prop.number;
    case "select":
      return prop.select?.name ?? null;
    case "multi_select":
      return prop.multi_select?.map((s: any) => s.name).join(", ") ?? "";
    case "date":
      return prop.date?.start ?? null;
    case "checkbox":
      return prop.checkbox ?? false;
    case "url":
      return prop.url ?? null;
    case "email":
      return prop.email ?? null;
    case "phone_number":
      return prop.phone_number ?? null;
    case "status":
      return prop.status?.name ?? null;
    case "formula":
      return prop.formula?.string ?? prop.formula?.number ?? null;
    default:
      return null;
  }
}

export class NotionConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "notion",
    displayName: "Notion",
    description: "Pages and database entries from Notion",
    icon: "book-open",
    auth: { kind: "api_key", label: "Notion Integration Token" },
    configSchema: [
      { key: "databaseId", label: "Database ID", type: "text", required: true },
      { key: "pageSize", label: "Page Size", type: "number", default: 50 },
      { key: "filter", label: "Filter (JSON)", type: "text" },
    ],
    provides: ["notion-page"],
    outputSchema: {
      pageId: { type: "string", label: "Page ID" },
      title: { type: "string", label: "Title" },
      url: { type: "url", label: "URL" },
      createdTime: { type: "datetime", label: "Created" },
      lastEdited: { type: "datetime", label: "Last Edited" },
    },
    defaultRefreshIntervalMs: 900_000,
    minRefreshIntervalMs: 300_000,
  };

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    const databaseId = options.databaseId as string;
    const pageSize = (options.pageSize as number) ?? 50;
    const filterStr = options.filter as string | undefined;

    if (!databaseId) {
      return {
        success: false,
        data: this.emptyDataset(),
        error: { code: "CONFIG_INVALID", message: "Database ID is required" },
        metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
      };
    }

    try {
      const body: Record<string, unknown> = { page_size: pageSize };
      if (filterStr) {
        try {
          body.filter = JSON.parse(filterStr);
        } catch {
          // ignore invalid filter
        }
      }

      const res = await fetch(
        `https://api.notion.com/v1/databases/${databaseId}/query`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${credential.apiKey}`,
            "Notion-Version": "2022-06-28",
          },
          body: JSON.stringify(body),
        },
      );

      if (!res.ok) {
        return {
          success: false,
          data: this.emptyDataset(),
          error: {
            code: res.status === 401 ? "AUTH_EXPIRED" : "API_ERROR",
            message: `HTTP ${res.status}: ${res.statusText}`,
          },
          metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
        };
      }

      const data = (await res.json()) as { results: any[] };
      const fields = { ...this.manifest.outputSchema };
      const records = data.results.map((page: any) => {
        const record: Record<string, string | number | boolean | null> = {
          pageId: page.id,
          title: "",
          url: page.url ?? "",
          createdTime: page.created_time ?? "",
          lastEdited: page.last_edited_time ?? "",
        };

        for (const [key, prop] of Object.entries(page.properties ?? {})) {
          const value = extractPropertyValue(prop);
          const propType = (prop as any).type;
          record[key] = value;

          if (!fields[key]) {
            fields[key] = {
              type: propType === "number" ? "number" : propType === "checkbox" ? "boolean" : propType === "date" ? "datetime" : "string",
              label: key,
            };
          }
          if (propType === "title") {
            record.title = value as string;
          }
        }
        return record;
      });

      return {
        success: true,
        data: {
          schemaVersion: 1,
          connectorTypeId: "notion",
          connectorInstanceId: "",
          fields,
          records,
        },
        metadata: {
          fetchedAt: Date.now(),
          recordCount: records.length,
          truncated: records.length >= pageSize,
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
      connectorTypeId: "notion",
      connectorInstanceId: "",
      fields: this.manifest.outputSchema,
      records: [],
    };
  }
}

export const notionConnector = new NotionConnector();
