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

export function QueryTab({ displayType, pipeline, fields, onUpdatePipeline, onUpdateDisplayOption }: QueryTabProps) {
  const steps = pipeline.steps;

  const handlePresetApply = (newSteps: TransformStep[], displayPatch: Record<string, unknown>) => {
    onUpdatePipeline(newSteps);
    for (const [key, value] of Object.entries(displayPatch)) {
      onUpdateDisplayOption(key, value);
    }
  };

  if (STATIC_TYPES.has(displayType)) {
    return <DefaultQueryPreset />;
  }

  const hasFields = Object.keys(fields).length > 0;

  return (
    <div className="space-y-4">
      {!hasFields && (
        <p className="text-xs text-surface-500 py-2">
          Connect a data source in the Data tab to build queries.
        </p>
      )}

      {hasFields && CHART_TYPES.has(displayType) && (
        <ChartQueryPreset
          displayType={displayType}
          fields={fields}
          onApply={handlePresetApply}
          initialSteps={steps}
        />
      )}

      {hasFields && displayType === "number-card" && (
        <NumberCardQueryPreset
          fields={fields}
          onApply={handlePresetApply}
          initialSteps={steps}
        />
      )}

      {hasFields && TABLE_TYPES.has(displayType) && (
        <TableQueryPreset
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
          onChange={onUpdatePipeline}
        />
      )}
    </div>
  );
}
