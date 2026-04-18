import { BaseConnector } from "@/connectors/base-connector.js";
import type {
  ConnectorManifest,
  FetchResult,
  StoredCredential,
  NormalizedDataSet,
  RemoteSelectOption,
} from "@/core/types/connector.js";
import type { DataFieldDescriptor, NormalizedRecord } from "@/core/types/common.js";

/**
 * Apple Health connector that reads JSON dumps produced by the iOS app
 * "Health Auto Export — JSON + CSV" from a Google Drive folder. The app
 * exports to a user-chosen folder on a schedule; this connector picks up
 * the newest dumps, parses them, and exposes **every** metric + workout in
 * a single unified flat table. Widgets filter down via the `kind` + `name`
 * discriminator columns.
 *
 * Auth: reuses the extension's shared Google OAuth token (same flow as
 * Gmail / Calendar / Tasks). Requires the `drive.readonly` scope.
 */

// ---------- Drive API helpers ----------

interface DriveFile {
  id: string;
  name: string;
  modifiedTime?: string;
  mimeType?: string;
}

const DRIVE_API = "https://www.googleapis.com/drive/v3";
const FOLDER_MIME = "application/vnd.google-apps.folder";

async function driveRequest<T>(path: string, token: string): Promise<T> {
  const res = await fetch(`${DRIVE_API}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(`Drive API ${res.status}: ${await res.text().catch(() => res.statusText)}`);
  }
  return (await res.json()) as T;
}

async function driveDownload(fileId: string, token: string): Promise<string> {
  const res = await fetch(`${DRIVE_API}/files/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(`Drive download ${res.status}: ${res.statusText}`);
  }
  return res.text();
}

async function listFolders(token: string): Promise<DriveFile[]> {
  // All folders the user has access to, newest first. Drive caps at 1000;
  // most users have far fewer, so a single page is fine.
  const q = encodeURIComponent(`mimeType='${FOLDER_MIME}' and trashed=false`);
  const fields = encodeURIComponent("files(id,name,modifiedTime,parents)");
  const json = await driveRequest<{ files: DriveFile[] }>(
    `/files?q=${q}&fields=${fields}&pageSize=200&orderBy=modifiedTime desc`,
    token,
  );
  return json.files ?? [];
}

async function listHealthAutoExportFiles(
  folderId: string,
  token: string,
): Promise<DriveFile[]> {
  const q = encodeURIComponent(
    `'${folderId}' in parents and name contains 'HealthAutoExport' and trashed=false`,
  );
  const fields = encodeURIComponent("files(id,name,modifiedTime)");
  const json = await driveRequest<{ files: DriveFile[] }>(
    `/files?q=${q}&fields=${fields}&pageSize=200&orderBy=name desc`,
    token,
  );
  return (json.files ?? []).filter((f) => f.name.endsWith(".json"));
}

// ---------- Health Auto Export JSON parsing ----------

interface RawMetricPoint {
  date: string;
  source?: string;
  qty?: number;
  // heart_rate-specific
  Min?: number;
  Avg?: number;
  Max?: number;
  // sleep_analysis-specific
  sleepStart?: string;
  sleepEnd?: string;
  inBedStart?: string;
  inBedEnd?: string;
  inBed?: number;
  asleep?: number;
  rem?: number;
  core?: number;
  deep?: number;
  awake?: number;
  totalSleep?: number;
}

interface RawMetric {
  name: string;
  units?: string;
  data: RawMetricPoint[];
}

interface RawScalar {
  qty: number;
  units?: string;
}

interface RawWorkoutSample {
  date: string;
  source?: string;
  units?: string;
  qty?: number;
  Min?: number;
  Avg?: number;
  Max?: number;
}

interface RawWorkout {
  id?: string;
  name?: string;
  start?: string;
  end?: string;
  duration?: number;
  avgHeartRate?: RawScalar;
  maxHeartRate?: RawScalar;
  heartRate?: { min?: number; avg?: number; max?: number };
  activeEnergyBurned?: RawScalar;
  stepCadence?: RawScalar;
  distance?: RawScalar;
  elevationUp?: RawScalar;
  intensity?: RawScalar;
  metadata?: Record<string, unknown>;
  stepCount?: RawWorkoutSample[] | RawScalar;
  activeEnergy?: RawWorkoutSample[];
  heartRateData?: RawWorkoutSample[];
  heartRateRecovery?: RawWorkoutSample[];
}

interface RawDump {
  data?: {
    metrics?: RawMetric[];
    workouts?: RawWorkout[];
  };
}

/** Health Auto Export dates look like `"2026-04-15 00:00:00 -0700"`, not
 *  ISO 8601. `new Date()` parses the space-separated variant on V8 so a
 *  direct conversion works; we round-trip to ISO for downstream consistency. */
function parseHealthDate(raw: string | undefined | null): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (isNaN(d.getTime())) return raw; // fall back to the original string
  return d.toISOString();
}

function toNum(v: unknown): number | null {
  if (typeof v === "number" && !isNaN(v)) return v;
  if (typeof v === "string" && v !== "") {
    const n = Number(v);
    return isNaN(n) ? null : n;
  }
  return null;
}

function toStr(v: unknown): string {
  return v == null ? "" : String(v);
}

// ---------- Unified schema ----------

/**
 * Every row is a sparse fill of this schema. The `kind` + `name` columns
 * discriminate; widgets filter down to the subset they care about:
 *
 * - `kind="metric"` rows fill `qty` (or `min`/`avg`/`max` for heart_rate,
 *   or the sleep stage columns for sleep_analysis)
 * - `kind="workout"` rows fill `workoutId`, `end`, `durationSec`,
 *   `avg`/`max` (HR), `calories`, `stepCadence`
 * - `kind="workout-sample"` rows fill `workoutId`, `series`, and either
 *   `min`/`avg`/`max` (HR series) or `qty` (activeEnergy/stepCount series)
 */
const UNIFIED_SCHEMA: Record<string, DataFieldDescriptor> = {
  kind: { type: "string", label: "Kind" },
  name: { type: "string", label: "Name" },
  date: { type: "datetime", label: "Date" },
  source: { type: "string", label: "Source" },
  units: { type: "string", label: "Units" },

  // Numeric value shared by metrics and non-HR samples
  qty: { type: "number", label: "Value" },

  // HR min/avg/max — used by heart_rate metrics, workout summary (avg/max),
  // and heartRateData samples
  min: { type: "number", label: "Min BPM" },
  avg: { type: "number", label: "Avg BPM" },
  max: { type: "number", label: "Max BPM" },

  // Sleep (kind=metric, name=sleep_analysis)
  sleepStart: { type: "datetime", label: "Sleep Start" },
  sleepEnd: { type: "datetime", label: "Sleep End" },
  inBedStart: { type: "datetime", label: "In Bed Start" },
  inBedEnd: { type: "datetime", label: "In Bed End" },
  inBed: { type: "number", label: "In Bed (hrs)" },
  asleep: { type: "number", label: "Asleep (hrs)" },
  totalSleep: { type: "number", label: "Total Sleep (hrs)" },
  rem: { type: "number", label: "REM (hrs)" },
  core: { type: "number", label: "Core (hrs)" },
  deep: { type: "number", label: "Deep (hrs)" },
  awake: { type: "number", label: "Awake (hrs)" },

  // Workout summary / sample
  workoutId: { type: "string", label: "Workout ID" },
  end: { type: "datetime", label: "End" },
  durationSec: { type: "number", label: "Duration (s)" },
  calories: { type: "number", label: "Active Calories" },
  stepCadence: { type: "number", label: "Step Cadence" },
  distance: { type: "number", label: "Distance" },
  distanceUnits: { type: "string", label: "Distance Units" },
  elevationUp: { type: "number", label: "Elevation Gain" },
  series: { type: "string", label: "Sample Series" },
};

// ---------- Unified record builder ----------

function buildUnifiedRecords(
  dumps: RawDump[],
  includeWorkoutSamples: boolean,
): NormalizedRecord[] {
  const rows: NormalizedRecord[] = [];

  for (const dump of dumps) {
    // ── Metrics ──────────────────────────────────────────
    for (const m of dump.data?.metrics ?? []) {
      const units = m.units ?? "";
      for (const pt of m.data ?? []) {
        if (m.name === "heart_rate") {
          rows.push({
            kind: "metric",
            name: m.name,
            date: parseHealthDate(pt.date),
            source: toStr(pt.source),
            units,
            min: toNum(pt.Min),
            avg: toNum(pt.Avg),
            max: toNum(pt.Max),
          });
        } else if (m.name === "sleep_analysis") {
          rows.push({
            kind: "metric",
            name: m.name,
            date: parseHealthDate(pt.date),
            source: toStr(pt.source),
            units,
            sleepStart: parseHealthDate(pt.sleepStart),
            sleepEnd: parseHealthDate(pt.sleepEnd),
            inBedStart: parseHealthDate(pt.inBedStart),
            inBedEnd: parseHealthDate(pt.inBedEnd),
            inBed: toNum(pt.inBed),
            asleep: toNum(pt.asleep),
            totalSleep: toNum(pt.totalSleep),
            rem: toNum(pt.rem),
            core: toNum(pt.core),
            deep: toNum(pt.deep),
            awake: toNum(pt.awake),
          });
        } else {
          rows.push({
            kind: "metric",
            name: m.name,
            date: parseHealthDate(pt.date),
            source: toStr(pt.source),
            units,
            qty: toNum(pt.qty),
          });
        }
      }
    }

    // ── Workouts ─────────────────────────────────────────
    for (const w of dump.data?.workouts ?? []) {
      rows.push({
        kind: "workout",
        name: toStr(w.name),
        date: parseHealthDate(w.start),
        workoutId: toStr(w.id),
        end: parseHealthDate(w.end),
        durationSec: toNum(w.duration),
        avg: toNum(w.avgHeartRate?.qty),
        max: toNum(w.maxHeartRate?.qty),
        calories: toNum(w.activeEnergyBurned?.qty),
        stepCadence: toNum(w.stepCadence?.qty),
        distance: toNum(w.distance?.qty),
        distanceUnits: toStr(w.distance?.units),
        elevationUp: toNum(w.elevationUp?.qty),
      });

      if (!includeWorkoutSamples) continue;

      // Emit per-sample rows. HR series fill min/avg/max; activeEnergy and
      // stepCount fill qty. `series` column disambiguates within the
      // workout-sample kind.
      const seriesNames = [
        "heartRateData",
        "heartRateRecovery",
        "activeEnergy",
        "stepCount",
      ] as const;
      for (const series of seriesNames) {
        const samples = (w as unknown as Record<string, unknown>)[series];
        if (!Array.isArray(samples)) continue;
        const isHR = series === "heartRateData" || series === "heartRateRecovery";
        for (const s of samples as RawWorkoutSample[]) {
          const base: NormalizedRecord = {
            kind: "workout-sample",
            name: toStr(w.name),
            date: parseHealthDate(s.date),
            source: toStr(s.source),
            units: toStr(s.units),
            series,
            workoutId: toStr(w.id),
          };
          if (isHR) {
            // Per-second heartRateData samples are a single BPM reading in
            // `qty`; day-bucketed heart_rate metric uses Min/Avg/Max. Accept
            // whichever shape the exporter gives us and normalize to `avg`.
            const bpm = toNum(s.qty) ?? toNum(s.Avg) ?? toNum(s.Max) ?? toNum(s.Min);
            base.avg = bpm;
            base.min = toNum(s.Min);
            base.max = toNum(s.Max);
            base.qty = toNum(s.qty);
          } else {
            base.qty = toNum(s.qty);
          }
          rows.push(base);
        }
      }
    }
  }

  return rows;
}

function applyDateFilter(
  rows: NormalizedRecord[],
  startDate: string,
  endDate: string,
): NormalizedRecord[] {
  if (!startDate && !endDate) return rows;
  const startMs = startDate ? new Date(startDate).getTime() : -Infinity;
  const endMs = endDate ? new Date(endDate).getTime() + 86400000 : Infinity; // inclusive end day
  return rows.filter((r) => {
    const raw = r.date;
    if (typeof raw !== "string" || !raw) return false;
    const t = new Date(raw).getTime();
    if (isNaN(t)) return false;
    return t >= startMs && t < endMs;
  });
}

function sortByDateAsc(rows: NormalizedRecord[]): NormalizedRecord[] {
  return [...rows].sort((a, b) => {
    const da = toStr(a.date);
    const db = toStr(b.date);
    return da.localeCompare(db);
  });
}

// ---------- Connector ----------

export class AppleHealthDriveConnector extends BaseConnector {
  readonly manifest: ConnectorManifest = {
    typeId: "apple-health-drive",
    displayName: "Apple Health (Auto Export)",
    description:
      "Apple Health data via the iOS 'Health Auto Export — JSON + CSV' app's Google Drive sync. Pulls every metric and workout into one unified table.",
    icon: "heart-pulse",
    auth: {
      kind: "oauth2",
      provider: "google",
      scopes: ["https://www.googleapis.com/auth/drive.readonly"],
    },
    configSchema: [
      {
        key: "folderId",
        label: "Drive Folder",
        type: "remote-select",
        placeholder: "Pick a folder containing HealthAutoExport files",
      },
      {
        key: "includeWorkoutSamples",
        label: "Include per-second workout samples (HR, cadence, etc.)",
        type: "toggle",
        default: false,
      },
      {
        key: "startDate",
        label: "Start Date (optional filter)",
        type: "date",
        default: "",
      },
      {
        key: "endDate",
        label: "End Date (optional filter)",
        type: "date",
        default: "",
      },
    ],
    provides: ["health", "fitness", "apple-health"],
    outputSchema: UNIFIED_SCHEMA,
    defaultRefreshIntervalMs: 3_600_000, // 1 hour — files update a few times a day at most
    minRefreshIntervalMs: 600_000,
  };

  async loadFieldOptions(
    fieldKey: string,
    credential: StoredCredential | null,
    _currentDraft: Record<string, unknown>,
  ): Promise<RemoteSelectOption[]> {
    const token = credential?.accessToken;
    if (!token) {
      throw new Error("Sign in to Google first to load Drive options");
    }

    if (fieldKey === "folderId") {
      const folders = await listFolders(token);
      return folders.map((f) => ({ label: f.name, value: f.id }));
    }

    return [];
  }

  async fetch(
    options: Record<string, unknown>,
    credential: StoredCredential,
  ): Promise<FetchResult> {
    const token = credential.accessToken;
    if (!token) {
      return this.errorResult(
        "AUTH_EXPIRED",
        "Google access token is missing — reconnect this connector",
      );
    }

    const folderId = (options.folderId as string) || "";
    const includeWorkoutSamples = Boolean(options.includeWorkoutSamples);
    const startDate = (options.startDate as string) || "";
    const endDate = (options.endDate as string) || "";

    if (!folderId) {
      return this.errorResult(
        "CONFIG_INVALID",
        "Pick a Drive folder containing HealthAutoExport files",
      );
    }

    try {
      const files = await listHealthAutoExportFiles(folderId, token);
      if (files.length === 0) {
        return this.errorResult(
          "API_ERROR",
          "No HealthAutoExport*.json files in the selected folder",
        );
      }

      // Download and parse in parallel. 12 MB worth of JSON with ~monthly
      // dumps is tiny; no pagination needed.
      const bodies = await Promise.all(files.map((f) => driveDownload(f.id, token)));
      const dumps: RawDump[] = [];
      for (const body of bodies) {
        try {
          dumps.push(JSON.parse(body) as RawDump);
        } catch {
          // Skip malformed files rather than failing the whole fetch.
        }
      }

      let records = buildUnifiedRecords(dumps, includeWorkoutSamples);
      records = applyDateFilter(records, startDate, endDate);
      records = sortByDateAsc(records);

      return {
        success: true,
        data: {
          schemaVersion: 1,
          connectorTypeId: "apple-health-drive",
          connectorInstanceId: "",
          fields: UNIFIED_SCHEMA,
          records,
        },
        metadata: {
          fetchedAt: Date.now(),
          recordCount: records.length,
          truncated: false,
        },
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Unknown error";
      // Drive returns 401 on expired tokens — bubble that up as AUTH_EXPIRED
      // so the UI can prompt for re-auth.
      const isAuth = /\b401\b/.test(msg);
      return this.errorResult(isAuth ? "AUTH_EXPIRED" : "API_ERROR", msg);
    }
  }

  private errorResult(
    code: "AUTH_EXPIRED" | "RATE_LIMITED" | "NETWORK_ERROR" | "API_ERROR" | "CONFIG_INVALID",
    message: string,
  ): FetchResult {
    const empty: NormalizedDataSet = {
      schemaVersion: 1,
      connectorTypeId: "apple-health-drive",
      connectorInstanceId: "",
      fields: UNIFIED_SCHEMA,
      records: [],
    };
    return {
      success: false,
      data: empty,
      error: { code, message },
      metadata: { fetchedAt: Date.now(), recordCount: 0, truncated: false },
    };
  }
}

export const appleHealthDriveConnector = new AppleHealthDriveConnector();
