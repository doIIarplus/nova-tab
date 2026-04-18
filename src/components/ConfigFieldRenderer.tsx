import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, AlertCircle } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { isDateMacro, resolveDateMacro, KNOWN_MACROS } from "@/core/pipeline/date-macros.js";
import type { ConnectorConfigField, RemoteSelectOption } from "@/core/types/connector.js";

interface ConfigFieldRendererProps {
  field: ConnectorConfigField;
  value: unknown;
  onChange: (value: unknown) => void;
  /** Optional CSS className applied to the outer wrapper */
  className?: string;
  /** If true, show a compact "label above input" layout. If false, only render input. */
  showLabel?: boolean;
  /**
   * Only required for `"remote-select"` fields. Called to load the option
   * list for a given field key. The parent is responsible for passing
   * credential + current draft into `connector.loadFieldOptions()`.
   */
  onLoadOptions?: (fieldKey: string) => Promise<RemoteSelectOption[]>;
  /**
   * For `"remote-select"` fields with `dependsOn`: the current values of
   * those dependency keys. When any of them change, the field refetches.
   * Parent should pass `{ folder: draft.folder, recordType: draft.recordType }`
   * or similar.
   */
  dependencyValues?: Record<string, unknown>;
}

/** Shared renderer for a single connector configSchema field. Used by the
 *  ConnectorManager edit/add forms and by the Query Workbench per-source
 *  config popover — single source of truth so any new field type added here
 *  propagates to every config-editing surface. */
export function ConfigFieldRenderer({
  field,
  value,
  onChange,
  className,
  showLabel = true,
  onLoadOptions,
  dependencyValues,
}: ConfigFieldRendererProps) {
  const effective = value ?? field.default ?? "";

  return (
    <div className={className}>
      {showLabel && (
        <label className="text-xs text-surface-500 mb-0.5 block">
          {field.label}
        </label>
      )}
      {renderInput(field, effective, onChange, onLoadOptions, dependencyValues)}
    </div>
  );
}

function renderInput(
  field: ConnectorConfigField,
  value: unknown,
  onChange: (v: unknown) => void,
  onLoadOptions?: (fieldKey: string) => Promise<RemoteSelectOption[]>,
  dependencyValues?: Record<string, unknown>,
) {
  switch (field.type) {
    case "select":
      return (
        <select
          value={String(value ?? "")}
          onChange={(e) => onChange(e.target.value)}
          className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-1.5 text-sm text-surface-200"
        >
          {field.options?.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      );
    case "toggle":
      return (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={Boolean(value)}
            onChange={(e) => onChange(e.target.checked)}
            className="rounded"
          />
          <span className="text-sm text-surface-300">{field.label}</span>
        </label>
      );
    case "date":
      return <DateFieldInput value={value} onChange={onChange} />;
    case "remote-select":
      return (
        <RemoteSelectInput
          field={field}
          value={value}
          onChange={onChange}
          onLoadOptions={onLoadOptions}
          dependencyValues={dependencyValues}
        />
      );
    case "number":
      return (
        <input
          type="number"
          value={String(value ?? "")}
          onChange={(e) => onChange(Number(e.target.value))}
          placeholder={field.label}
          className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-1.5 text-sm text-surface-200"
        />
      );
    default:
      return (
        <input
          type="text"
          value={String(value ?? "")}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.label}
          className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-1.5 text-sm text-surface-200"
        />
      );
  }
}

/** Remote-select: dropdown populated by an async callback. Auto-fetches on
 *  mount and whenever any of the declared `dependsOn` values change. Shows
 *  loading, error, and empty states. Manual refresh button forces a reload. */
function RemoteSelectInput({
  field,
  value,
  onChange,
  onLoadOptions,
  dependencyValues,
}: {
  field: ConnectorConfigField;
  value: unknown;
  onChange: (v: unknown) => void;
  onLoadOptions?: (fieldKey: string) => Promise<RemoteSelectOption[]>;
  dependencyValues?: Record<string, unknown>;
}) {
  const [options, setOptions] = useState<RemoteSelectOption[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqIdRef = useRef(0);

  // Serialize dependency values to a stable string so the effect can key on it.
  const depKey = useMemo(() => {
    if (!field.dependsOn || field.dependsOn.length === 0) return "";
    return field.dependsOn
      .map((k) => `${k}=${String(dependencyValues?.[k] ?? "")}`)
      .join("|");
  }, [field.dependsOn, dependencyValues]);

  const load = async () => {
    if (!onLoadOptions) {
      setError("No loader wired");
      return;
    }
    // Guard: if dependency fields are empty, don't bother calling — most
    // connectors can't produce useful options without them.
    if (field.dependsOn?.some((k) => !dependencyValues?.[k])) {
      setOptions(null);
      setError(null);
      setLoading(false);
      return;
    }
    const myId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const opts = await onLoadOptions(field.key);
      if (myId !== reqIdRef.current) return; // stale
      setOptions(opts);
    } catch (e) {
      if (myId !== reqIdRef.current) return;
      setError(e instanceof Error ? e.message : "Failed to load options");
      setOptions(null);
    } finally {
      if (myId === reqIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depKey]);

  const placeholder = field.placeholder ?? "Select…";
  const valueStr = value == null ? "" : String(value);
  const hasOptions = options !== null && options.length > 0;
  const depsNotReady = field.dependsOn?.some((k) => !dependencyValues?.[k]);

  return (
    <div className="space-y-1">
      <div className="flex gap-1">
        <select
          value={valueStr}
          onChange={(e) => onChange(e.target.value)}
          disabled={loading || !hasOptions}
          className={cn(
            "flex-1 bg-surface-800 border border-surface-700 rounded-lg px-3 py-1.5 text-sm",
            hasOptions ? "text-surface-200" : "text-surface-500",
          )}
        >
          {!hasOptions && (
            <option value="">
              {loading
                ? "Loading…"
                : depsNotReady
                  ? (field.placeholder ?? "Waiting for dependencies…")
                  : error
                    ? "Failed to load"
                    : options && options.length === 0
                      ? "No options available"
                      : placeholder}
            </option>
          )}
          {/* Show the current value as a fallback option if it isn't in the
              loaded list — keeps saved values visible until the user picks
              a new one. */}
          {hasOptions &&
            valueStr !== "" &&
            !options!.some((o) => o.value === valueStr) && (
              <option value={valueStr}>{valueStr} (not in list)</option>
            )}
          {options?.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
              {opt.hint ? ` — ${opt.hint}` : ""}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className={cn(
            "shrink-0 px-2 rounded-md border border-surface-700",
            loading
              ? "text-surface-600"
              : "text-surface-400 hover:text-surface-100 hover:bg-surface-800 cursor-pointer",
          )}
          title="Refresh"
          aria-label="Refresh options"
        >
          <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
        </button>
      </div>
      {error && (
        <p className="flex items-center gap-1 text-xs text-red-400 pl-1">
          <AlertCircle size={12} />
          {error}
        </p>
      )}
    </div>
  );
}

type DateMode = "fixed" | "relative";

/** Date field with dual-mode input: a fixed ISO date (`YYYY-MM-DD`) or a
 *  relative macro from KNOWN_MACROS. The live resolution preview below the
 *  input shows what the macro resolves to at this instant, so the user can
 *  confirm they picked the right one before hitting Fetch Live. */
function DateFieldInput({
  value,
  onChange,
}: {
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const str = typeof value === "string" ? value : "";
  const mode: DateMode = isDateMacro(str) ? "relative" : "fixed";

  const resolvedPreview = useMemo(() => {
    if (mode !== "relative" || !str) return null;
    const resolved = resolveDateMacro(str);
    if (typeof resolved !== "string" || resolved === str) return null;
    const d = new Date(resolved);
    if (isNaN(d.getTime())) return null;
    return d.toLocaleString([], {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }, [mode, str]);

  const setMode = (next: DateMode) => {
    if (next === mode) return;
    if (next === "relative") {
      onChange("{{today}}");
    } else {
      const today = new Date();
      const iso = today.toISOString().slice(0, 10);
      onChange(iso);
    }
  };

  return (
    <div className="space-y-1">
      <div className="flex gap-1">
        <button
          type="button"
          onClick={() => setMode("fixed")}
          className={cn(
            "px-2 py-1 text-xs rounded-md transition-colors cursor-pointer",
            mode === "fixed"
              ? "bg-accent-500/20 text-accent-300"
              : "bg-surface-800 text-surface-500 hover:text-surface-300",
          )}
        >
          Fixed
        </button>
        <button
          type="button"
          onClick={() => setMode("relative")}
          className={cn(
            "px-2 py-1 text-xs rounded-md transition-colors cursor-pointer",
            mode === "relative"
              ? "bg-accent-500/20 text-accent-300"
              : "bg-surface-800 text-surface-500 hover:text-surface-300",
          )}
        >
          Relative
        </button>
      </div>
      {mode === "fixed" ? (
        <input
          type="date"
          value={isDateMacro(str) ? "" : str}
          onChange={(e) => onChange(e.target.value)}
          className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-1.5 text-sm text-surface-200"
        />
      ) : (
        <>
          <select
            value={isDateMacro(str) ? str : "{{today}}"}
            onChange={(e) => onChange(e.target.value)}
            className="w-full bg-surface-800 border border-surface-700 rounded-lg px-3 py-1.5 text-sm text-surface-200"
          >
            <optgroup label="Relative">
              {KNOWN_MACROS.filter((m) => m.group === "relative").map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </optgroup>
            <optgroup label="Boundary">
              {KNOWN_MACROS.filter((m) => m.group === "boundary").map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </optgroup>
            <optgroup label="Offset">
              {KNOWN_MACROS.filter((m) => m.group === "offset").map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </optgroup>
          </select>
          {resolvedPreview && (
            <p className="text-xs text-surface-500 pl-1 tabular-nums">
              → {resolvedPreview}
            </p>
          )}
        </>
      )}
    </div>
  );
}
