import type {
  ConnectorTypeId,
  ConnectorInstanceId,
  DataFieldDescriptor,
  NormalizedRecord,
} from "./common.js";

/**
 * Discriminated union describing how a connector authenticates with its data source.
 * The `kind` field determines which auth flow the ConnectorManager UI presents.
 *
 * @example
 * // OAuth2 with Google scopes
 * const auth: AuthConfig = {
 *   kind: "oauth2",
 *   provider: "google",
 *   scopes: ["https://www.googleapis.com/auth/gmail.readonly"],
 * };
 *
 * @example
 * // Simple API key
 * const auth: AuthConfig = {
 *   kind: "api_key",
 *   label: "API Key",
 *   helpUrl: "https://example.com/docs/api-keys",
 * };
 *
 * @example
 * // No authentication needed (public API)
 * const auth: AuthConfig = { kind: "none" };
 */
export type AuthConfig =
  | {
      /** OAuth 2.0 authorization code flow. */
      kind: "oauth2";
      /** Which OAuth provider handles the flow. */
      provider: "google" | "notion" | "custom";
      /** OAuth scopes to request. */
      scopes: string[];
    }
  | {
      /** User-provided API key or bearer token. */
      kind: "api_key";
      /** Label shown in the credential input field (e.g. "API Key", "Bearer Token"). */
      label: string;
      /** Optional URL to the provider's API key documentation. */
      helpUrl?: string;
    }
  | {
      /** Plaid Link token exchange flow. */
      kind: "plaid_link";
    }
  | {
      /** No authentication required (public APIs). */
      kind: "none";
    };

/**
 * Defines a single user-configurable field in a connector's settings panel.
 * The array of these in {@link ConnectorManifest.configSchema} generates the
 * connector setup form automatically.
 *
 * @example
 * const field: ConnectorConfigField = {
 *   key: "latitude",
 *   label: "Latitude",
 *   type: "text",
 *   required: true,
 *   default: "40.7128",
 * };
 *
 * @example
 * // A select dropdown
 * const field: ConnectorConfigField = {
 *   key: "units",
 *   label: "Temperature Unit",
 *   type: "select",
 *   default: "fahrenheit",
 *   options: [
 *     { label: "Fahrenheit", value: "fahrenheit" },
 *     { label: "Celsius", value: "celsius" },
 *   ],
 * };
 */
export interface ConnectorConfigField {
  /** Unique key used to store and retrieve the value in the connector's options record. */
  key: string;

  /** Human-readable label shown next to the input in the settings UI. */
  label: string;

  /**
   * Input control type.
   * - `"text"` - Single-line text input
   * - `"number"` - Numeric input
   * - `"select"` - Dropdown; requires {@link options}
   * - `"toggle"` - Boolean on/off switch
   * - `"url"` - URL input with validation
   * - `"date"` - Date picker with macro support (stored as ISO `YYYY-MM-DD` or
   *   a macro string like `{{today_start}}` / `{{now-7d}}` that is resolved at
   *   fetch time via `resolveConfigMacros()`)
   * - `"remote-select"` - Dropdown populated at edit time by calling
   *   `DataConnector.loadFieldOptions(key, credential, currentDraft)`. Useful
   *   for picking live resources (Drive folders, Notion databases, etc.) that
   *   the user shouldn't have to enter by ID. Requires the connector to
   *   implement {@link DataConnector.loadFieldOptions}.
   */
  type: "text" | "number" | "select" | "toggle" | "url" | "date" | "remote-select";

  /** Default value pre-filled when the connector is first added. */
  default?: unknown;

  /** Whether the field must have a value before the connector can be saved. */
  required?: boolean;

  /** Options for `"select"` type fields. Each entry has a display label and stored value. */
  options?: { label: string; value: string }[];

  /**
   * For `"remote-select"` fields: keys of other config fields that this
   * field's option list depends on. When any of those values change, the
   * options are refetched (e.g. picking a folder invalidates a nested file
   * picker). Ignored for static field types.
   */
  dependsOn?: string[];

  /**
   * Optional placeholder text shown when a `"remote-select"` field has not
   * yet loaded its options (e.g. "Pick a folder first").
   */
  placeholder?: string;
}

/**
 * A single option returned from {@link DataConnector.loadFieldOptions}.
 * Mirrors the shape of static `select` options.
 */
export interface RemoteSelectOption {
  label: string;
  value: string;
  /** Optional secondary text shown next to the label (e.g. file count, modified time). */
  hint?: string;
}

/**
 * Static metadata describing a connector's identity, capabilities, auth requirements,
 * configuration schema, and output shape. Every connector exposes a manifest as a
 * readonly property. The system uses it to:
 *
 * 1. Register the connector in the {@link ConnectorRegistry}
 * 2. Render the connector setup UI (auth flow + config fields)
 * 3. Describe available output fields so widgets can bind to them
 * 4. Control refresh intervals for the background fetch scheduler
 *
 * @example
 * const manifest: ConnectorManifest = {
 *   typeId: "open-meteo",
 *   displayName: "Open-Meteo",
 *   description: "Weather forecast and current conditions (free, no API key)",
 *   icon: "cloud-sun",
 *   auth: { kind: "none" },
 *   configSchema: [
 *     { key: "latitude", label: "Latitude", type: "text", required: true, default: "40.7128" },
 *     { key: "longitude", label: "Longitude", type: "text", required: true, default: "-74.0060" },
 *   ],
 *   provides: ["weather"],
 *   outputSchema: {
 *     tempMax: { type: "number", label: "High Temp" },
 *     tempMin: { type: "number", label: "Low Temp" },
 *     weatherDescription: { type: "string", label: "Conditions" },
 *   },
 *   defaultRefreshIntervalMs: 1_800_000, // 30 minutes
 *   minRefreshIntervalMs: 600_000,       // 10 minutes
 * };
 */
export interface ConnectorManifest {
  /**
   * Unique identifier for this connector type. Must be kebab-case and globally unique
   * across all registered connectors (e.g. "gmail", "open-meteo", "custom-api").
   */
  typeId: ConnectorTypeId;

  /** Human-readable name shown in the ConnectorManager UI (e.g. "Open-Meteo"). */
  displayName: string;

  /** Short description shown below the connector name in the picker. */
  description: string;

  /**
   * Lucide icon name displayed next to the connector in the UI.
   * Must be a valid Lucide icon identifier (e.g. "cloud-sun", "mail", "globe").
   */
  icon: string;

  /** Authentication configuration. Determines the auth flow presented to the user. */
  auth: AuthConfig;

  /**
   * Array of user-configurable fields. Rendered as a form in the connector settings panel.
   * Values are stored in {@link ConnectorInstanceConfig.options} and passed to `fetch()`.
   */
  configSchema: ConnectorConfigField[];

  /**
   * Tags describing what kind of data this connector provides (e.g. `["weather"]`,
   * `["email", "threads"]`). Used for connector discovery and widget suggestions.
   */
  provides: string[];

  /**
   * Describes the shape of records this connector produces. Keys are field names,
   * values are {@link DataFieldDescriptor} objects. This schema is used by the
   * widget settings panel to let users bind fields to chart axes, table columns, etc.
   *
   * For connectors with dynamic output (like Custom API), this can be an empty object `{}`.
   */
  outputSchema: Record<string, DataFieldDescriptor>;

  /**
   * Default interval between automatic background fetches, in milliseconds.
   * The user can override this per-instance. The scheduler uses this when no
   * custom interval is configured.
   */
  defaultRefreshIntervalMs: number;

  /**
   * Minimum allowed refresh interval in milliseconds. Prevents users from
   * hammering the API. The UI enforces this as a lower bound.
   */
  minRefreshIntervalMs: number;
}

/**
 * The normalized output of a connector's `fetch()` call. This is the canonical data
 * format stored in `chrome.storage.local` and consumed by the widget pipeline.
 *
 * **Key constraints:**
 * - All records must be flat (values are `string | number | boolean | null` only)
 * - Dates must be ISO 8601 strings (e.g. `"2025-04-11T14:30:00Z"`)
 * - Field names in `records` must match keys in `fields`
 * - No nested objects or arrays in record values
 *
 * @example
 * const dataset: NormalizedDataSet = {
 *   schemaVersion: 1,
 *   connectorTypeId: "open-meteo",
 *   connectorInstanceId: "open-meteo-1712345678-abc1",
 *   fields: {
 *     date: { type: "datetime", label: "Date" },
 *     tempMax: { type: "number", label: "High Temp" },
 *     weatherDescription: { type: "string", label: "Conditions" },
 *   },
 *   records: [
 *     { date: "2025-04-11", tempMax: 72, weatherDescription: "Partly cloudy" },
 *     { date: "2025-04-12", tempMax: 68, weatherDescription: "Slight rain" },
 *   ],
 * };
 */
export interface NormalizedDataSet {
  /**
   * Schema version for forward compatibility. Currently always `1`.
   * Increment if the dataset structure changes in a breaking way.
   */
  schemaVersion: number;

  /** The connector type that produced this dataset (e.g. "gmail", "open-meteo"). */
  connectorTypeId: ConnectorTypeId;

  /**
   * The specific connector instance that produced this dataset.
   * Set to `""` during fetch; the background service worker fills in the real ID
   * before writing to storage.
   */
  connectorInstanceId: ConnectorInstanceId;

  /** Field (column) definitions. Keys are field names used in records. */
  fields: Record<string, DataFieldDescriptor>;

  /** Flat data records. Each record's keys must be a subset of keys in {@link fields}. */
  records: NormalizedRecord[];
}

/**
 * The complete result returned by {@link DataConnector.fetch}. Contains the data,
 * success/error status, and metadata about the fetch operation.
 *
 * On success, `success` is `true` and `data` contains the records. On failure,
 * `success` is `false`, `error` describes what went wrong, and `data` may contain
 * stale records or an empty dataset.
 *
 * @example
 * // Successful fetch
 * const result: FetchResult = {
 *   success: true,
 *   data: myDataset,
 *   metadata: { fetchedAt: Date.now(), recordCount: 42, truncated: false },
 * };
 *
 * @example
 * // Failed fetch
 * const result: FetchResult = {
 *   success: false,
 *   data: emptyDataset,
 *   error: { code: "AUTH_EXPIRED", message: "Token expired" },
 *   metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
 * };
 */
export interface FetchResult {
  /** Whether the fetch completed without errors. */
  success: boolean;

  /**
   * The normalized dataset. Present on both success and failure.
   * On failure, this may be an empty dataset or stale cached data.
   */
  data: NormalizedDataSet;

  /** Error details when `success` is `false`. Undefined on successful fetches. */
  error?: FetchError;

  /** Metadata about the fetch operation (timing, record count, pagination). */
  metadata: FetchMetadata;
}

/**
 * Structured error returned when a connector fetch fails.
 * The `code` field enables the system to take appropriate action
 * (e.g. trigger a re-auth flow for AUTH_EXPIRED, back off for RATE_LIMITED).
 *
 * @example
 * const error: FetchError = {
 *   code: "RATE_LIMITED",
 *   message: "Too many requests, try again later",
 *   retryAfterMs: 60_000,
 * };
 */
export interface FetchError {
  /**
   * Machine-readable error code.
   * - `"AUTH_EXPIRED"` - Credential is invalid or expired; triggers re-auth
   * - `"RATE_LIMITED"` - API rate limit hit; scheduler backs off
   * - `"NETWORK_ERROR"` - Network connectivity issue
   * - `"API_ERROR"` - Upstream API returned an error response
   * - `"CONFIG_INVALID"` - Connector options are misconfigured
   */
  code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "API_ERROR" | "CONFIG_INVALID";

  /** Human-readable error description shown to the user. */
  message: string;

  /**
   * Hint for the scheduler: minimum time to wait before retrying, in milliseconds.
   * Most relevant for `"RATE_LIMITED"` errors.
   */
  retryAfterMs?: number;

  /**
   * Original technical detail (HTTP status line, exception text) kept for
   * debugging surfaces such as the Data Explorer. The service worker rewrites
   * `message` into user-facing copy before storing and moves the raw text
   * here, so UI should show `message` and only offer `detail` on demand.
   */
  detail?: string;
}

/**
 * Metadata about a completed fetch operation. Stored alongside the dataset
 * in `chrome.storage.local` for cache management and pagination.
 *
 * @example
 * const meta: FetchMetadata = {
 *   fetchedAt: Date.now(),
 *   recordCount: 150,
 *   truncated: true,
 *   nextCursor: "page2_token_abc",
 * };
 */
export interface FetchMetadata {
  /** Unix timestamp (ms) when the fetch completed. */
  fetchedAt: number;

  /** Number of records in the returned dataset. */
  recordCount: number;

  /** `true` if the API had more data that was not fetched (pagination limit hit). */
  truncated: boolean;

  /**
   * Opaque pagination cursor for fetching the next page.
   * Passed back to the connector on subsequent fetches if the system supports pagination.
   */
  nextCursor?: string;
}

/**
 * Persisted credential for a connector instance. Stored securely in
 * `chrome.storage.local`. The shape of populated fields depends on the
 * connector's {@link AuthConfig.kind}.
 *
 * @example
 * // OAuth2 credential
 * const cred: StoredCredential = {
 *   connectorInstanceId: "gmail-abc123",
 *   authKind: "oauth2",
 *   accessToken: "ya29.a0...",
 *   refreshToken: "1//0e...",
 *   expiresAt: Date.now() + 3600_000,
 * };
 *
 * @example
 * // API key credential
 * const cred: StoredCredential = {
 *   connectorInstanceId: "custom-api-xyz789",
 *   authKind: "api_key",
 *   apiKey: "sk-live-abc123def456",
 * };
 */
export interface StoredCredential {
  /** The connector instance this credential belongs to. */
  connectorInstanceId: ConnectorInstanceId;

  /** Which auth method this credential was created with. */
  authKind: AuthConfig["kind"];

  /** OAuth2 access token. Present when `authKind` is `"oauth2"`. */
  accessToken?: string;

  /** OAuth2 refresh token. Present when `authKind` is `"oauth2"`. */
  refreshToken?: string;

  /** API key or bearer token. Present when `authKind` is `"api_key"`. */
  apiKey?: string;

  /** Unix timestamp (ms) when the access token expires. Used to trigger proactive refresh. */
  expiresAt?: number;

  /**
   * Email address of the OAuth account this credential belongs to. Used as a
   * `login_hint` for silent token refresh (so Google/provider picks the same
   * account without showing a picker) and displayed on the connector instance
   * row so the user can tell which account is connected. Present when
   * `authKind` is `"oauth2"` and the provider returns a userinfo endpoint.
   */
  accountEmail?: string;
}

/**
 * Result of validating a connector's configuration and credentials.
 * Returned by {@link DataConnector.validateConfig}.
 *
 * @example
 * // Valid configuration
 * const ok: ValidationResult = { valid: true };
 *
 * @example
 * // Invalid configuration
 * const bad: ValidationResult = { valid: false, error: "API URL is required" };
 */
export interface ValidationResult {
  /** `true` if the configuration and credentials are valid and the connector can fetch data. */
  valid: boolean;

  /** Human-readable error message explaining why validation failed. */
  error?: string;
}

/**
 * The core interface that all connectors must implement. Defines the contract between
 * the connector system and individual data source plugins.
 *
 * **Data flow:**
 * 1. The background service worker calls `fetch()` on a schedule (via `chrome.alarms`)
 * 2. The connector fetches data from its external API
 * 3. The connector returns a {@link FetchResult} containing a {@link NormalizedDataSet}
 * 4. The service worker writes the dataset to `chrome.storage.local`
 * 5. Widgets read the data reactively via `useWidgetData` and the transform pipeline
 *
 * **Implementation notes:**
 * - Extend {@link BaseConnector} instead of implementing this interface directly;
 *   it provides a default `validateConfig()` implementation
 * - The `manifest` property must be a static readonly object (no dynamic computation)
 * - `fetch()` must return flat records only (see {@link NormalizedDataSet} constraints)
 * - Set `connectorInstanceId` to `""` in the returned dataset; the system fills it in
 *
 * @example
 * class WeatherConnector extends BaseConnector {
 *   readonly manifest: ConnectorManifest = {
 *     typeId: "my-weather",
 *     displayName: "My Weather",
 *     description: "Current weather from Example API",
 *     icon: "cloud-sun",
 *     auth: { kind: "api_key", label: "API Key" },
 *     configSchema: [
 *       { key: "city", label: "City", type: "text", required: true },
 *     ],
 *     provides: ["weather"],
 *     outputSchema: {
 *       city: { type: "string", label: "City" },
 *       temp: { type: "number", label: "Temperature" },
 *     },
 *     defaultRefreshIntervalMs: 1_800_000,
 *     minRefreshIntervalMs: 600_000,
 *   };
 *
 *   async fetch(options: Record<string, unknown>, credential: StoredCredential): Promise<FetchResult> {
 *     const city = options.city as string;
 *     const res = await fetch(`https://api.example.com/weather?city=${city}`, {
 *       headers: { Authorization: `Bearer ${credential.apiKey}` },
 *     });
 *     const json = await res.json();
 *     return {
 *       success: true,
 *       data: {
 *         schemaVersion: 1,
 *         connectorTypeId: "my-weather",
 *         connectorInstanceId: "",
 *         fields: this.manifest.outputSchema,
 *         records: [{ city: json.city, temp: json.temperature }],
 *       },
 *       metadata: { fetchedAt: Date.now(), recordCount: 1, truncated: false },
 *     };
 *   }
 * }
 */
export interface DataConnector {
  /**
   * Static metadata about this connector. Must be a readonly property that never changes
   * at runtime. Used for registration, UI rendering, and schema discovery.
   */
  readonly manifest: ConnectorManifest;

  /**
   * Fetches data from the external source and returns it as a {@link NormalizedDataSet}.
   *
   * Called by the background service worker on a schedule. Must handle all errors
   * gracefully and return a {@link FetchResult} (never throw).
   *
   * @param options - User-configured options from {@link ConnectorInstanceConfig.options}.
   *   Keys match the `key` values in {@link ConnectorManifest.configSchema}.
   * @param credential - The stored credential for this connector instance.
   *   Shape depends on the auth kind (OAuth2 tokens, API key, or empty for "none").
   * @returns A promise resolving to a {@link FetchResult} with the data or error details.
   */
  fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult>;

  /**
   * Validates that the connector's configuration and credentials are correct.
   * Called when the user saves connector settings.
   *
   * The default implementation in {@link BaseConnector} performs a trial `fetch()`
   * and returns the result. Override this for cheaper validation (e.g. checking
   * required fields without making an API call).
   *
   * @param options - User-configured options to validate.
   * @param credential - The credential to validate.
   * @returns A promise resolving to a {@link ValidationResult}.
   */
  validateConfig(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<ValidationResult>;

  /**
   * Optional method to refresh an expired OAuth2 credential. Called by the auth
   * manager when an access token has expired and a refresh token is available.
   *
   * @param credential - The credential with an expired access token.
   * @returns A promise resolving to an updated credential, or `null` if refresh
   *   failed and the user must re-authenticate.
   */
  refreshAuth?(credential: StoredCredential): Promise<StoredCredential | null>;

  /**
   * Optional method to dynamically load options for a `"remote-select"` config
   * field. Called by the connector settings UI (ConnectorManager forms and the
   * Query Workbench per-source popover) whenever the field mounts or any of
   * its declared `dependsOn` values change.
   *
   * @param fieldKey - The `key` of the field to load options for.
   * @param credential - The current credential for this connector instance.
   *   May be `null` when the user has not yet completed auth in the add flow.
   * @param currentDraft - The current draft options object, so fields that
   *   depend on other fields (e.g. "which file" depends on "which folder")
   *   can read the latest values.
   * @returns A promise resolving to the list of options, or `null` if the
   *   field key is unknown.
   */
  loadFieldOptions?(
    fieldKey: string,
    credential: StoredCredential | null,
    currentDraft: Record<string, unknown>,
  ): Promise<RemoteSelectOption[]>;
}

/**
 * Persisted configuration for a single connector instance. Stored in the
 * connector Zustand store and synced to `chrome.storage.local`.
 *
 * A user can create multiple instances of the same connector type (e.g. two
 * Custom API connectors pointing at different endpoints).
 *
 * @example
 * const instance: ConnectorInstanceConfig = {
 *   instanceId: "open-meteo-1712345678-abc1",
 *   typeId: "open-meteo",
 *   displayName: "NYC Weather",
 *   enabled: true,
 *   refreshIntervalMs: 1_800_000,
 *   options: { latitude: "40.7128", longitude: "-74.0060", units: "fahrenheit" },
 *   createdAt: 1712345678000,
 *   updatedAt: 1712345678000,
 * };
 */
export interface ConnectorInstanceConfig {
  /** Unique ID for this instance. Generated when the user adds the connector. */
  instanceId: ConnectorInstanceId;

  /** The connector type this instance belongs to. References {@link ConnectorManifest.typeId}. */
  typeId: ConnectorTypeId;

  /** User-editable display name shown in the sidebar (e.g. "NYC Weather"). */
  displayName: string;

  /** Whether this instance is actively fetching data on its schedule. */
  enabled: boolean;

  /**
   * How often the background worker fetches new data, in milliseconds.
   * Must be >= {@link ConnectorManifest.minRefreshIntervalMs}.
   */
  refreshIntervalMs: number;

  /**
   * User-configured values matching the connector's {@link ConnectorManifest.configSchema}.
   * Passed as the `options` argument to `fetch()` and `validateConfig()`.
   */
  options: Record<string, unknown>;

  /** Unix timestamp (ms) when this instance was created. */
  createdAt: number;

  /** Unix timestamp (ms) when this instance was last modified. */
  updatedAt: number;
}

/**
 * A cached dataset entry stored in `chrome.storage.local`. Wraps a
 * {@link NormalizedDataSet} with cache metadata for freshness tracking
 * and error recovery.
 *
 * The background service worker writes these entries after each fetch.
 * The `useWidgetData` hook reads them reactively.
 *
 * @example
 * const entry: StoredDataEntry = {
 *   connectorInstanceId: "open-meteo-abc123",
 *   dataset: myDataset,
 *   fetchedAt: Date.now(),
 *   expiresAt: Date.now() + 1_800_000,
 *   status: "fresh",
 *   consecutiveErrors: 0,
 * };
 */
export interface StoredDataEntry {
  /** The connector instance that produced this data. */
  connectorInstanceId: ConnectorInstanceId;

  /** The normalized dataset from the most recent successful fetch. */
  dataset: NormalizedDataSet;

  /** Unix timestamp (ms) when the data was last fetched. */
  fetchedAt: number;

  /** Unix timestamp (ms) after which this data is considered stale. */
  expiresAt: number;

  /**
   * Current freshness status.
   * - `"fresh"` - Data was fetched recently and is within its expiry window
   * - `"stale"` - Data is past its expiry but still usable as a fallback
   * - `"error"` - The last fetch failed; `lastError` has details
   */
  status: "fresh" | "stale" | "error";

  /** Error details from the most recent failed fetch. */
  lastError?: FetchError;

  /**
   * Number of consecutive fetch failures. Used by the scheduler to implement
   * exponential backoff. Resets to 0 on a successful fetch.
   */
  consecutiveErrors: number;

  /**
   * Unix timestamp (ms) before which the scheduler must not retry this
   * instance after a failure. Set from `FetchError.retryAfterMs` when the API
   * provided one, otherwise from exponential backoff. Cleared on success.
   */
  nextRetryAt?: number;
}
