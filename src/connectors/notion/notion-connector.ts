import { BaseConnector, intOption } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";
import type { DataFieldDescriptor } from "@/core/types/common.js";

/** Join every rich-text segment — a title with a bold word in the middle is
 *  several segments, and taking only the first one truncated it. */
function plainText(segments: any): string {
  return Array.isArray(segments) ? segments.map((s: any) => s?.plain_text ?? "").join("") : "";
}

function extractPropertyValue(prop: any): string | number | boolean | null {
  if (!prop) return null;
  switch (prop.type) {
    case "title":
      return plainText(prop.title);
    case "rich_text":
      return plainText(prop.rich_text);
    case "number":
      return prop.number ?? null;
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
    case "created_time":
      return prop.created_time ?? null;
    case "last_edited_time":
      return prop.last_edited_time ?? null;
    case "people":
      return prop.people?.map((p: any) => p?.name ?? p?.person?.email ?? "").filter(Boolean).join(", ") ?? "";
    case "created_by":
      return prop.created_by?.name ?? null;
    case "last_edited_by":
      return prop.last_edited_by?.name ?? null;
    case "relation":
      return Array.isArray(prop.relation) ? prop.relation.length : null;
    case "files":
      return prop.files?.map((f: any) => f?.name ?? "").filter(Boolean).join(", ") ?? "";
    case "unique_id":
      return prop.unique_id?.number != null
        ? `${prop.unique_id.prefix ? `${prop.unique_id.prefix}-` : ""}${prop.unique_id.number}`
        : null;
    case "formula": {
      // Formulas can return string, number, boolean or date — the old code
      // only read string/number and dropped the rest.
      const f = prop.formula;
      if (!f) return null;
      if (f.type === "date") return f.date?.start ?? null;
      return f[f.type] ?? null;
    }
    case "rollup": {
      const r = prop.rollup;
      if (!r) return null;
      if (r.type === "number") return r.number ?? null;
      if (r.type === "date") return r.date?.start ?? null;
      if (r.type === "array") return Array.isArray(r.array) ? r.array.length : null;
      return null;
    }
    default:
      return null;
  }
}

function fieldTypeFor(prop: any): DataFieldDescriptor["type"] {
  switch (prop?.type) {
    case "number":
    case "relation":
      return "number";
    case "checkbox":
      return "boolean";
    case "date":
    case "created_time":
    case "last_edited_time":
      return "datetime";
    case "url":
      return "url";
    case "formula": {
      const t = prop.formula?.type;
      return t === "number" ? "number" : t === "boolean" ? "boolean" : t === "date" ? "datetime" : "string";
    }
    case "rollup": {
      const t = prop.rollup?.type;
      return t === "number" || t === "array" ? "number" : t === "date" ? "datetime" : "string";
    }
    default:
      return "string";
  }
}

/** Accept a bare id, a dashed UUID, or a pasted Notion URL. */
function normalizeDatabaseId(raw: string): string | null {
  const trimmed = raw.trim();
  const compact = trimmed.replace(/-/g, "");
  // Pasted URLs: …/My-DB-0123456789abcdef0123456789abcdef?v=…
  const fromUrl = /([0-9a-f]{32})(?:[?#/]|$)/i.exec(compact);
  if (fromUrl) return fromUrl[1]!.toLowerCase();
  return /^[0-9a-f]{32}$/i.test(compact) ? compact.toLowerCase() : null;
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
    const rawId = typeof options.databaseId === "string" ? options.databaseId : "";
    // "Page size" is the total number of rows to load; Notion caps a single
    // request at 100, so larger values page through results.
    const limit = intOption(options.pageSize, 50, 1, 1000);
    const filterStr = typeof options.filter === "string" ? options.filter.trim() : "";

    if (!rawId.trim()) {
      return this.error("CONFIG_INVALID", "Add the Notion database ID (or paste the database link) in Connectors.");
    }
    const databaseId = normalizeDatabaseId(rawId);
    if (!databaseId) {
      return this.error(
        "CONFIG_INVALID",
        "That Notion database ID doesn't look right — paste the database's link from Notion instead.",
      );
    }
    if (!credential.apiKey) {
      return this.error("AUTH_EXPIRED", "Notion Integration Token is required");
    }

    let filter: unknown;
    if (filterStr) {
      try {
        filter = JSON.parse(filterStr);
      } catch {
        // Silently ignoring a broken filter returned every row as if it
        // matched — surface it instead.
        return this.error("CONFIG_INVALID", "The Notion filter isn't valid JSON — fix it in Connectors or clear it.");
      }
    }

    try {
      const results: any[] = [];
      let cursor: string | undefined;
      let hasMore = false;
      do {
        const body: Record<string, unknown> = { page_size: Math.min(100, limit - results.length) };
        if (filter !== undefined) body.filter = filter;
        if (cursor) body.start_cursor = cursor;

        const res = await fetch(`https://api.notion.com/v1/databases/${databaseId}/query`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${credential.apiKey}`,
            "Notion-Version": "2022-06-28",
          },
          body: JSON.stringify(body),
        });

        if (!res.ok) {
          return this.httpError(res);
        }

        const data = (await res.json()) as { results?: any[]; has_more?: boolean; next_cursor?: string | null };
        results.push(...(data.results ?? []));
        hasMore = Boolean(data.has_more && data.next_cursor);
        cursor = data.next_cursor ?? undefined;
      } while (hasMore && results.length < limit);

      const fields: Record<string, DataFieldDescriptor> = { ...this.manifest.outputSchema };
      const records = results.map((page: any) => {
        const record: Record<string, string | number | boolean | null> = {
          pageId: page.id,
          title: "",
          url: page.url ?? "",
          createdTime: page.created_time ?? "",
          lastEdited: page.last_edited_time ?? "",
        };

        for (const [key, prop] of Object.entries(page.properties ?? {})) {
          const value = extractPropertyValue(prop);
          const propType = (prop as any)?.type;
          if (propType === "title") {
            record.title = (value as string) ?? "";
          }
          // Don't let a property named like a built-in column ("url",
          // "title") overwrite it with a different value.
          if (key in this.manifest.outputSchema && key !== "title") continue;
          record[key] = value;

          if (!fields[key]) {
            fields[key] = { type: fieldTypeFor(prop), label: key };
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
          truncated: hasMore,
          ...(hasMore && cursor ? { nextCursor: cursor } : {}),
        },
      };
    } catch (e) {
      return this.error("NETWORK_ERROR", e instanceof Error ? e.message : "Network error");
    }
  }

  /** Notion explains most failures in the response body — use it. */
  private async httpError(res: Response): Promise<FetchResult> {
    const body = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
    if (res.status === 401) return this.error("AUTH_EXPIRED", `HTTP 401: ${body?.message ?? "Unauthorized"}`);
    if (res.status === 404 || body?.code === "object_not_found") {
      return this.error(
        "CONFIG_INVALID",
        "Notion can't find that database — open it in Notion and add your integration under Connections.",
      );
    }
    if (res.status === 400 && body?.code === "validation_error") {
      return this.error("CONFIG_INVALID", "Notion rejected the filter — check the property names and filter JSON.");
    }
    if (res.status === 429) {
      const retry = Number(res.headers.get("Retry-After"));
      return this.error("RATE_LIMITED", "Rate limit exceeded", Number.isFinite(retry) && retry > 0 ? retry * 1000 : undefined);
    }
    return this.error("API_ERROR", `HTTP ${res.status}: ${body?.message ?? res.statusText}`);
  }

  private error(
    code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "API_ERROR" | "CONFIG_INVALID",
    message: string,
    retryAfterMs?: number,
  ): FetchResult {
    return {
      success: false,
      data: this.emptyDataset(),
      error: { code, message, ...(retryAfterMs ? { retryAfterMs } : {}) },
      metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
    };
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
