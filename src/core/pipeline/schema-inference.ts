import type { DataFieldDescriptor } from "@/core/types/common.js";
import type {
  TransformStep,
  SelectFieldsStep,
  RenameFieldStep,
  GroupByStep,
  AggregateStep,
  TimeSeriesBucketStep,
  ComputedFieldStep,
  WindowFunctionStep,
} from "@/core/types/transform.js";

/**
 * Walk a list of transform steps and infer the output field schema
 * without executing the pipeline. Used by the Display tab so field
 * dropdowns reflect query output rather than raw connector fields.
 */
export function inferOutputSchema(
  inputFields: Record<string, DataFieldDescriptor>,
  steps: TransformStep[],
): Record<string, DataFieldDescriptor> {
  let fields = { ...inputFields };

  for (const step of steps) {
    switch (step.type) {
      case "filter":
      case "sort":
      case "limit":
        // These steps don't change the field schema
        break;

      case "select_fields": {
        const s = step as SelectFieldsStep;
        const next: Record<string, DataFieldDescriptor> = {};
        for (const f of s.fields) {
          if (fields[f]) next[f] = fields[f];
        }
        fields = next;
        break;
      }

      case "rename_field": {
        const s = step as RenameFieldStep;
        const next: Record<string, DataFieldDescriptor> = {};
        for (const [key, desc] of Object.entries(fields)) {
          next[s.renames[key] ?? key] = desc;
        }
        fields = next;
        break;
      }

      case "group_by": {
        const s = step as GroupByStep;
        const next: Record<string, DataFieldDescriptor> = {};
        for (const f of s.groupFields) {
          if (fields[f]) next[f] = fields[f];
        }
        for (const agg of s.aggregations) {
          next[agg.outputField] = {
            type: "number",
            label: agg.outputLabel ?? agg.outputField,
          };
        }
        fields = next;
        break;
      }

      case "aggregate": {
        const s = step as AggregateStep;
        const next: Record<string, DataFieldDescriptor> = {};
        for (const agg of s.aggregations) {
          next[agg.outputField] = {
            type: "number",
            label: agg.outputLabel ?? agg.outputField,
          };
        }
        fields = next;
        break;
      }

      case "time_series_bucket": {
        const s = step as TimeSeriesBucketStep;
        const next: Record<string, DataFieldDescriptor> = {
          [s.bucketField]: { type: "string", label: s.bucketField },
        };
        for (const agg of s.aggregations) {
          next[agg.outputField] = {
            type: "number",
            label: agg.outputLabel ?? agg.outputField,
          };
        }
        fields = next;
        break;
      }

      case "computed_field": {
        const s = step as ComputedFieldStep;
        fields = {
          ...fields,
          [s.outputField]: { type: s.outputType, label: s.outputLabel },
        };
        break;
      }

      case "window_function": {
        const w = step as WindowFunctionStep;
        fields = {
          ...fields,
          [w.outputField]: {
            type: "number",
            label: w.outputLabel ?? w.outputField,
          },
        };
        break;
      }

      case "having":
        // HAVING filters rows but doesn't change schema
        break;

      case "merge":
      case "custom_expression":
        // These are complex — pass through fields unchanged for inference purposes
        break;
    }
  }

  return fields;
}
