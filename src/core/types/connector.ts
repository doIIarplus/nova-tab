import type {
  ConnectorTypeId,
  ConnectorInstanceId,
  DataFieldDescriptor,
  NormalizedRecord,
} from "./common.js";

export type AuthConfig =
  | { kind: "oauth2"; provider: "google" | "notion" | "custom"; scopes: string[] }
  | { kind: "api_key"; label: string; helpUrl?: string }
  | { kind: "plaid_link" }
  | { kind: "none" };

export interface ConnectorConfigField {
  key: string;
  label: string;
  type: "text" | "number" | "select" | "toggle" | "url";
  default?: unknown;
  required?: boolean;
  options?: { label: string; value: string }[];
}

export interface ConnectorManifest {
  typeId: ConnectorTypeId;
  displayName: string;
  description: string;
  icon: string;
  auth: AuthConfig;
  configSchema: ConnectorConfigField[];
  provides: string[];
  outputSchema: Record<string, DataFieldDescriptor>;
  defaultRefreshIntervalMs: number;
  minRefreshIntervalMs: number;
}

export interface NormalizedDataSet {
  schemaVersion: number;
  connectorTypeId: ConnectorTypeId;
  connectorInstanceId: ConnectorInstanceId;
  fields: Record<string, DataFieldDescriptor>;
  records: NormalizedRecord[];
}

export interface FetchResult {
  success: boolean;
  data: NormalizedDataSet;
  error?: FetchError;
  metadata: FetchMetadata;
}

export interface FetchError {
  code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "API_ERROR" | "CONFIG_INVALID";
  message: string;
  retryAfterMs?: number;
}

export interface FetchMetadata {
  fetchedAt: number;
  recordCount: number;
  truncated: boolean;
  nextCursor?: string;
}

export interface StoredCredential {
  connectorInstanceId: ConnectorInstanceId;
  authKind: AuthConfig["kind"];
  accessToken?: string;
  refreshToken?: string;
  apiKey?: string;
  expiresAt?: number;
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export interface DataConnector {
  readonly manifest: ConnectorManifest;
  fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult>;
  validateConfig(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<ValidationResult>;
  refreshAuth?(credential: StoredCredential): Promise<StoredCredential | null>;
}

export interface ConnectorInstanceConfig {
  instanceId: ConnectorInstanceId;
  typeId: ConnectorTypeId;
  displayName: string;
  enabled: boolean;
  refreshIntervalMs: number;
  options: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
}

export interface StoredDataEntry {
  connectorInstanceId: ConnectorInstanceId;
  dataset: NormalizedDataSet;
  fetchedAt: number;
  expiresAt: number;
  status: "fresh" | "stale" | "error";
  lastError?: FetchError;
  consecutiveErrors: number;
}
