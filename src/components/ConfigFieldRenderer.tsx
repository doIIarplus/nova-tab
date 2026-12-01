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

/** Shared input shell (STYLE_GUIDE §7.2). Exported so other connector-config
 *  surfaces (ConnectorManager forms) render identical controls. */
export const CONFIG_INPUT_CLS =
  "w-full bg-surface-800 border border-surface-700 rounded-md px-3 h-9 text-sm text-surface-100 " +
  "placeholder:text-surface-500 focus:outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/30 " +
  "transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed";

/** True when a config value counts as "filled in" for required-field checks. */
export function isConfigValueEmpty(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && value.trim() === "");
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
      {/* Toggles render their own inline label — don't print it twice. */}
      {showLabel && field.type !== "toggle" && (
        <label className="text-xs font-medium text-surface-300 mb-1 block">
          {field.label}
          {field.required && <span className="text-surface-500 font-normal"> (required)</span>}
        </label>
      )}
      {/* Numbers get the raw value so an emptied box stays empty (the default
          shows as a placeholder instead of snapping back in). */}
      {renderInput(field, field.type === "number" ? value : effective, onChange, onLoadOptions, dependencyValues)}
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
          aria-label={field.label}
          className={CONFIG_INPUT_CLS}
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
        <label className="flex items-center gap-2 min-h-8 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(value)}
            onChange={(e) => onChange(e.target.checked)}
            className="w-4 h-4 rounded-md accent-[var(--color-accent-500)] cursor-pointer"
          />
          <span className="text-sm text-surface-200">{field.label}</span>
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
      return <NumberFieldInput field={field} value={value} onChange={onChange} />;
    default:
      return (
        <input
          type={field.type === "url" ? "url" : "text"}
          value={String(value ?? "")}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.type === "url" ? "https://…" : field.label}
          aria-label={field.label}
          className={CONFIG_INPUT_CLS}
        />
      );
  }
}

/** Number input with a local text draft. Without it, clearing the box snapped
 *  back to the field default (or to 0 via Number("")), so retyping "5" over
 *  "10" produced "105"/"05". The committed value is `undefined` while empty. */
function NumberFieldInput({
  field,
  value,
  onChange,
}: {
  field: ConnectorConfigField;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const external = value === "" || value == null ? "" : String(value);
  const [text, setText] = useState(external);
  // Re-sync when the value changes from outside (revert, preset load…), but
  // leave in-progress text like "1." alone when it already means the same.
  useEffect(() => {
    setText((prev) =>
      (prev === "") === (external === "") && Number(prev) === Number(external) ? prev : external,
    );
  }, [external]);

  return (
    <input
      type="number"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        if (e.target.value === "") onChange(undefined);
        else if (!Number.isNaN(Number(e.target.value))) onChange(Number(e.target.value));
      }}
      placeholder={field.default != null ? `Default: ${String(field.default)}` : field.label}
      aria-label={field.label}
      className={cn(CONFIG_INPUT_CLS, "tabular-nums")}
    />
  );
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
      setError("Options can't be loaded here — set this field from Data sources instead.");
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
      setError(
        e instanceof Error
          ? `Couldn't load options: ${e.message}`
          : "Couldn't load options — check the connection and retry.",
      );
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
          aria-label={field.label}
          aria-busy={loading}
          className={cn(
            CONFIG_INPUT_CLS,
            "flex-1 w-auto min-w-0",
            !hasOptions && "text-surface-500",
          )}
        >
          {!hasOptions && (
            <option value="">
              {loading
                ? "Loading…"
                : depsNotReady
                  ? (field.placeholder ?? "Waiting for dependencies…")
                  : error
                    ? "Couldn't load options"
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
            "shrink-0 w-9 h-9 flex items-center justify-center rounded-md border border-surface-700 transition-colors",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
            loading
              ? "text-surface-600 cursor-not-allowed"
              : "text-surface-400 hover:text-surface-100 hover:bg-surface-800 cursor-pointer",
          )}
          title="Reload options"
          aria-label={`Reload ${field.label} options`}
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
        </button>
      </div>
      {error && (
        <p role="alert" className="flex items-start gap-1 text-xs text-danger-default pl-1">
          <AlertCircle size={12} className="mt-0.5 shrink-0" />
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
      // Local calendar date — toISOString() is UTC and lands on the wrong
      // day for anyone west of Greenwich in the evening.
      const d = new Date();
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      onChange(iso);
    }
  };

  return (
    <div className="space-y-1">
      <div className="flex gap-1" role="group" aria-label="Date mode">
        {(["fixed", "relative"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            aria-pressed={mode === m}
            className={cn(
              "px-2 h-7 text-xs font-medium rounded-md transition-colors cursor-pointer",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
              mode === m
                ? "bg-accent-500/20 text-accent-400"
                : "bg-surface-800 text-surface-400 hover:text-surface-200",
            )}
          >
            {m === "fixed" ? "Fixed date" : "Relative"}
          </button>
        ))}
      </div>
      {mode === "fixed" ? (
        <input
          type="date"
          value={isDateMacro(str) ? "" : str}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Date"
          className={cn(CONFIG_INPUT_CLS, "tabular-nums")}
        />
      ) : (
        <>
          <select
            value={isDateMacro(str) ? str : "{{today}}"}
            onChange={(e) => onChange(e.target.value)}
            aria-label="Relative date"
            className={CONFIG_INPUT_CLS}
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
            <p className="text-xs text-surface-400 pl-1 tabular-nums">
              Currently {resolvedPreview}
            </p>
          )}
        </>
      )}
    </div>
  );
}
