import { BaseConnector } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
} from "@/core/types/connector.js";
import type { DataFieldDescriptor } from "@/core/types/common.js";

interface FieldMapping {
  sourcePath: string;
  targetField: string;
  targetType: DataFieldDescriptor["type"];
  label: string;
}

function getNestedValue(obj: unknown, path: string): unknown {
  const parts = path.split(".");
  let current = obj;
  for (const part of parts) {
    if (current === null || current === undefined) return null;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function castValue(
  value: unknown,
  type: DataFieldDescriptor["type"],
): string | number | boolean | null {
  if (value === null || value === undefined) return null;
  switch (type) {
    case "number":
    case "currency": {
      // Non-numeric values become null ("—"), not a fabricated 0
      if (typeof value === "string" && value.trim() === "") return null;
      const n = typeof value === "number" ? value : Number(String(value).replace(/[,$\s]/g, ""));
      return Number.isFinite(n) ? n : null;
    }
    case "boolean": {
      if (typeof value === "string") {
        const s = value.trim().toLowerCase();
        if (["false", "0", "no", "off", ""].includes(s)) return false;
        return true;
      }
      return Boolean(value);
    }
    case "datetime": {
      // Epoch numbers → ISO so date filters / sorting work downstream
      if (typeof value === "number" && Number.isFinite(value)) {
        const ms = Math.abs(value) < 1e11 ? value * 1000 : value;
        const d = new Date(ms);
        return Number.isNaN(d.getTime()) ? String(value) : d.toISOString();
      }
      return typeof value === "object" ? JSON.stringify(value) : String(value);
    }
    case "string":
    case "url":
    case "richtext":
    default:
      // Objects/arrays → JSON instead of "[object Object]"
      return typeof value === "object" ? JSON.stringify(value) : String(value);
  }
}

/** With no field mappings configured, expose every top-level scalar field of
 *  the response rows instead of returning rows with no columns. */
function inferMappings(rawRecords: unknown[]): FieldMapping[] {
  const seen = new Map<string, DataFieldDescriptor["type"]>();
  for (const raw of rawRecords.slice(0, 50)) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (seen.has(key) || value === null || value === undefined) continue;
      if (typeof value === "number") seen.set(key, "number");
      else if (typeof value === "boolean") seen.set(key, "boolean");
      else if (typeof value === "string") {
        seen.set(key, /^\d{4}-\d{2}-\d{2}/.test(value) ? "datetime" : /^https?:\/\//.test(value) ? "url" : "string");
      }
    }
    if (seen.size >= 50) break;
  }
  return [...seen.entries()].map(([key, type]) => ({
    sourcePath: key,
    targetField: key,
    targetType: type,
    label: key,
  }));
}

export class CustomApiConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "custom-api",
    displayName: "Custom REST API",
    description: "Connect to any REST API endpoint",
    icon: "globe",
    auth: { kind: "api_key", label: "API Key / Bearer Token" },
    configSchema: [
      { key: "url", label: "API URL", type: "url", required: true },
      {
        key: "method",
        label: "Method",
        type: "select",
        default: "GET",
        options: [
          { label: "GET", value: "GET" },
          { label: "POST", value: "POST" },
        ],
      },
      { key: "headers", label: "Extra Headers (JSON)", type: "text" },
      { key: "body", label: "Request Body (JSON)", type: "text" },
      { key: "responsePath", label: "Response data path (e.g. data.items)", type: "text", default: "" },
      { key: "fieldMappings", label: "Field Mappings (JSON)", type: "text", required: true },
    ],
    provides: ["custom"],
    outputSchema: {},
    defaultRefreshIntervalMs: 600_000,
    minRefreshIntervalMs: 60_000,
  };

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    const url = typeof options.url === "string" ? options.url.trim() : "";
    const method = options.method === "POST" ? "POST" : "GET";
    const responsePath = typeof options.responsePath === "string" ? options.responsePath.trim() : "";

    if (!url) {
      return {
        success: false,
        data: emptyDataset("custom-api", ""),
        error: { code: "CONFIG_INVALID", message: "API URL is required" },
        metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
      };
    }

    // Validate URL protocol — enforce HTTPS except for localhost development
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" && !parsed.hostname.match(/^(localhost|127\.0\.0\.1|\[::1\])$/)) {
        return {
          success: false,
          data: emptyDataset("custom-api", ""),
          error: { code: "CONFIG_INVALID", message: "Only HTTPS URLs are allowed (except localhost)" },
          metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
        };
      }
    } catch {
      return {
        success: false,
        data: emptyDataset("custom-api", ""),
        error: { code: "CONFIG_INVALID", message: "Invalid URL" },
        metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
      };
    }

    // Header safety: block sensitive headers that could be used for credential exfiltration
    const BLOCKED_HEADERS = new Set([
      "cookie", "set-cookie", "x-forwarded-for", "x-forwarded-host",
      "x-forwarded-proto", "proxy-authorization", "host", "origin", "referer",
    ]);

    let extraHeaders: Record<string, string> = {};
    if (options.headers) {
      try {
        const parsed = JSON.parse(options.headers as string);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
        for (const [key, value] of Object.entries(parsed)) {
          if (BLOCKED_HEADERS.has(key.toLowerCase())) continue;
          extraHeaders[key] = String(value);
        }
      } catch {
        return {
          success: false,
          data: emptyDataset("custom-api", ""),
          error: { code: "CONFIG_INVALID", message: "Extra Headers is not valid JSON" },
          metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
        };
      }
    }

    let fieldMappings: FieldMapping[] = [];
    if (typeof options.fieldMappings === "string" && options.fieldMappings.trim()) {
      try {
        fieldMappings = JSON.parse(options.fieldMappings);
        if (!Array.isArray(fieldMappings)) throw new Error("not an array");
      } catch {
        return {
          success: false,
          data: emptyDataset("custom-api", ""),
          error: {
            code: "CONFIG_INVALID",
            message: "Field mappings must be a JSON list like [{\"sourcePath\": \"name\", \"targetField\": \"name\", \"targetType\": \"string\"}].",
          },
          metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
        };
      }
    } else if (Array.isArray(options.fieldMappings)) {
      fieldMappings = options.fieldMappings as FieldMapping[];
    }
    fieldMappings = fieldMappings.filter(
      (m): m is FieldMapping =>
        !!m && typeof m === "object" && typeof m.sourcePath === "string" && m.sourcePath !== "",
    ).map((m) => ({
      ...m,
      targetField: typeof m.targetField === "string" && m.targetField ? m.targetField : m.sourcePath,
      targetType: m.targetType ?? "string",
      label: m.label ?? m.targetField ?? m.sourcePath,
    }));

    let body: string | undefined;
    if (options.body) {
      try {
        JSON.parse(options.body as string);
        body = options.body as string;
      } catch {
        return {
          success: false,
          data: emptyDataset("custom-api", ""),
          error: { code: "CONFIG_INVALID", message: "Request Body is not valid JSON" },
          metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
        };
      }
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    // Only apply the default Bearer scheme when the user hasn't supplied
    // their own Authorization header — user-configured headers win. Header
    // names are case-insensitive, so drop any default whose name the user
    // re-specified in different case (otherwise fetch merges both values).
    if (credential.apiKey) {
      headers["Authorization"] = `Bearer ${credential.apiKey}`;
    }
    if (method === "GET") delete headers["Content-Type"];
    const userHeaderNames = new Set(Object.keys(extraHeaders).map((k) => k.toLowerCase()));
    for (const k of Object.keys(headers)) {
      if (userHeaderNames.has(k.toLowerCase())) delete headers[k];
    }
    Object.assign(headers, extraHeaders);

    try {
      const response = await fetch(url, {
        method,
        headers,
        body: method === "POST" && body ? body : undefined,
      });

      if (!response.ok) {
        return {
          success: false,
          data: emptyDataset("custom-api", ""),
          error: {
            code:
              response.status === 429
                ? "RATE_LIMITED"
                : response.status === 401 || response.status === 403
                  ? "AUTH_EXPIRED"
                  : "API_ERROR",
            message: `HTTP ${response.status}: ${response.statusText}`,
          },
          metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
        };
      }

      let json: unknown;
      try {
        json = await response.json();
      } catch {
        return {
          success: false,
          data: emptyDataset("custom-api", ""),
          error: { code: "API_ERROR", message: "Unexpected response format (expected JSON)" },
          metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
        };
      }
      let rawRecords: unknown[] = [];

      if (responsePath) {
        const data = getNestedValue(json, responsePath);
        rawRecords = Array.isArray(data) ? data : data ? [data] : [];
      } else if (Array.isArray(json)) {
        rawRecords = json;
      } else {
        rawRecords = [json];
      }

      if (fieldMappings.length === 0) fieldMappings = inferMappings(rawRecords);

      const fields: Record<string, DataFieldDescriptor> = {};
      for (const mapping of fieldMappings) {
        fields[mapping.targetField] = {
          type: mapping.targetType,
          label: mapping.label,
        };
      }

      const records = rawRecords.map((raw) => {
        const record: Record<string, string | number | boolean | null> = {};
        for (const mapping of fieldMappings) {
          const value = getNestedValue(raw, mapping.sourcePath);
          record[mapping.targetField] = castValue(value, mapping.targetType);
        }
        return record;
      });

      const dataset: NormalizedDataSet = {
        schemaVersion: 1,
        connectorTypeId: "custom-api",
        connectorInstanceId: "",
        fields,
        records,
      };

      return {
        success: true,
        data: dataset,
        metadata: {
          fetchedAt: Date.now(),
          recordCount: records.length,
          truncated: false,
        },
      };
    } catch (e) {
      return {
        success: false,
        data: emptyDataset("custom-api", ""),
        error: {
          code: "NETWORK_ERROR",
          message: e instanceof Error ? e.message : "Network error",
        },
        metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
      };
    }
  }
}

function emptyDataset(typeId: string, instanceId: string): NormalizedDataSet {
  return {
    schemaVersion: 1,
    connectorTypeId: typeId,
    connectorInstanceId: instanceId,
    fields: {},
    records: [],
  };
}

export const customApiConnector = new CustomApiConnector();
