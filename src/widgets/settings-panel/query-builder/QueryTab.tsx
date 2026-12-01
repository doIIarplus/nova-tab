import { useState } from "react";
import type { DataFieldDescriptor } from "@/core/types/common.js";
import type { TransformStep, TransformPipeline } from "@/core/types/transform.js";
import type { DisplayType } from "@/core/types/widget.js";
import { ChartQueryPreset } from "./presets/ChartQueryPreset.js";
import { NumberCardQueryPreset } from "./presets/NumberCardQueryPreset.js";
import { TableQueryPreset } from "./presets/TableQueryPreset.js";
import { DefaultQueryPreset } from "./presets/DefaultQueryPreset.js";
import { GenericStepBuilder } from "./steps/GenericStepBuilder.js";

interface QueryTabProps {
  displayType: DisplayType;
  pipeline: TransformPipeline;
  fields: Record<string, DataFieldDescriptor>;
  onUpdatePipeline: (steps: TransformStep[]) => void;
  onUpdateDisplayOption: (key: string, value: unknown) => void;
}

const CHART_TYPES = new Set<DisplayType>(["bar-chart", "line-chart", "pie-chart"]);
const TABLE_TYPES = new Set<DisplayType>(["table", "list", "timeline", "calendar-view", "credit-cards", "accounts", "markdown"]);
const STATIC_TYPES = new Set<DisplayType>(["clock", "greeting", "quick-links", "chat", "notes"]);

/** Step types each preset reads and rewrites. Everything else (computed
 *  fields, renames, column selection added under "Advanced") belongs to the
 *  user and must survive a preset edit. */
const PRESET_OWNED: Record<"chart" | "number" | "table", Set<TransformStep["type"]>> = {
  chart: new Set(["filter", "group_by", "time_series_bucket", "sort"]),
  number: new Set(["filter", "aggregate"]),
  table: new Set(["filter", "sort", "limit"]),
};

/**
 * Replace the preset-owned steps with `presetSteps`, keeping every other step
 * in place. The preset block goes where the first owned step was (or at the
 * end), so custom steps before/after it keep their position relative to it.
 */
export function mergePresetSteps(
  existing: TransformStep[],
  presetSteps: TransformStep[],
  owned: Set<TransformStep["type"]>,
): TransformStep[] {
  const firstOwned = existing.findIndex((s) => owned.has(s.type));
  const kept = existing.filter((s) => !owned.has(s.type));
  if (firstOwned === -1) return [...kept, ...presetSteps];
  const insertAt = existing.slice(0, firstOwned).filter((s) => !owned.has(s.type)).length;
  return [...kept.slice(0, insertAt), ...presetSteps, ...kept.slice(insertAt)];
}

export function QueryTab({ displayType, pipeline, fields, onUpdatePipeline, onUpdateDisplayOption }: QueryTabProps) {
  const steps = pipeline.steps;
  // Presets keep local form state seeded from the pipeline. When the advanced
  // builder edits the same steps, remount the preset so it re-reads them
  // instead of re-applying a stale copy on the next change.
  const [presetKey, setPresetKey] = useState(0);

  const presetKind = CHART_TYPES.has(displayType)
    ? "chart"
    : displayType === "number-card"
      ? "number"
      : TABLE_TYPES.has(displayType)
        ? "table"
        : null;

  const handlePresetApply = (newSteps: TransformStep[], displayPatch: Record<string, unknown>) => {
    onUpdatePipeline(presetKind ? mergePresetSteps(steps, newSteps, PRESET_OWNED[presetKind]) : newSteps);
    for (const [key, value] of Object.entries(displayPatch)) {
      onUpdateDisplayOption(key, value);
    }
  };

  const handleAdvancedChange = (next: TransformStep[]) => {
    onUpdatePipeline(next);
    setPresetKey((k) => k + 1);
  };

  if (STATIC_TYPES.has(displayType)) {
    return <DefaultQueryPreset />;
  }

  const hasFields = Object.keys(fields).length > 0;

  return (
    <div className="space-y-5">
      {!hasFields && (
        <div className="px-4 py-5 rounded-lg bg-surface-800/40 text-center">
          <p className="text-sm font-medium text-surface-300">No fields to query yet</p>
          <p className="text-xs text-surface-500 mt-1">
            Add a data source on the Data tab. If you just added one, its first fetch may still be running.
          </p>
        </div>
      )}

      {hasFields && presetKind === "chart" && (
        <ChartQueryPreset
          key={presetKey}
          displayType={displayType}
          fields={fields}
          onApply={handlePresetApply}
          initialSteps={steps}
        />
      )}

      {hasFields && presetKind === "number" && (
        <NumberCardQueryPreset
          key={presetKey}
          fields={fields}
          onApply={handlePresetApply}
          initialSteps={steps}
        />
      )}

      {hasFields && presetKind === "table" && (
        <TableQueryPreset
          key={presetKey}
          fields={fields}
          onApply={handlePresetApply}
          initialSteps={steps}
          showSort={displayType !== "calendar-view"}
          showLimit={displayType === "table" || displayType === "list" || displayType === "markdown"}
        />
      )}

      {hasFields && (
        <GenericStepBuilder
          steps={steps}
          fields={fields}
          onChange={handleAdvancedChange}
        />
      )}
    </div>
  );
}
