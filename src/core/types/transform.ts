import type { ConnectorInstanceId, DataFieldDescriptor } from "./common.js";

export interface FilterCondition {
  field: string;
  operator:
    | "eq" | "neq" | "gt" | "gte" | "lt" | "lte"
    | "contains" | "not_contains"
    | "starts_with" | "ends_with"
    | "is_null" | "is_not_null"
    | "in" | "not_in" | "between";
  value?: string | number | boolean | null;
  values?: (string | number)[];
}

export interface AggregationDef {
  sourceField: string;
  operation:
    | "sum" | "avg" | "min" | "max"
    | "count" | "count_distinct"
    | "first" | "last"
    | "median" | "p50" | "p95" | "p99";
  outputField: string;
  outputLabel?: string;
}

interface TransformStepBase {
  type: string;
  label?: string;
}

export interface FilterStep extends TransformStepBase {
  type: "filter";
  conditions: FilterCondition[];
  logic: "and" | "or";
}

export interface SortStep extends TransformStepBase {
  type: "sort";
  sorts: { field: string; direction: "asc" | "desc" }[];
}

export interface GroupByStep extends TransformStepBase {
  type: "group_by";
  groupFields: string[];
  aggregations: AggregationDef[];
}

export interface AggregateStep extends TransformStepBase {
  type: "aggregate";
  aggregations: AggregationDef[];
}

export interface ComputedFieldStep extends TransformStepBase {
  type: "computed_field";
  outputField: string;
  outputLabel: string;
  outputType: DataFieldDescriptor["type"];
  expression: string;
}

export interface SelectFieldsStep extends TransformStepBase {
  type: "select_fields";
  fields: string[];
}

export interface RenameFieldStep extends TransformStepBase {
  type: "rename_field";
  renames: Record<string, string>;
}

export interface LimitStep extends TransformStepBase {
  type: "limit";
  count: number;
  offset?: number;
}

export interface TimeSeriesBucketStep extends TransformStepBase {
  type: "time_series_bucket";
  dateField: string;
  bucket: "hour" | "day" | "week" | "month" | "quarter" | "year";
  aggregations: AggregationDef[];
  bucketField: string;
  fillGaps?: boolean;
  timezone?: string;
}

export interface MergeStep extends TransformStepBase {
  type: "merge";
  strategy: "union" | "join";
  joinConfig?: {
    leftSource: ConnectorInstanceId;
    rightSource: ConnectorInstanceId;
    leftField: string;
    rightField: string;
    joinType: "inner" | "left" | "right" | "full";
  };
}

export interface CustomExpressionStep extends TransformStepBase {
  type: "custom_expression";
  scope: "row" | "table";
  expression: string;
  outputField?: string;
  outputLabel?: string;
  outputType?: DataFieldDescriptor["type"];
}

export interface WindowFunctionStep extends TransformStepBase {
  type: "window_function";
  function:
    | "row_number" | "rank"
    | "running_total" | "moving_avg"
    | "lag" | "lead"
    | "percent_of_total";
  sourceField: string;
  outputField: string;
  outputLabel?: string;
  partitionBy?: string[];
  orderBy?: { field: string; direction: "asc" | "desc" }[];
  windowSize?: number;
}

export interface HavingStep extends TransformStepBase {
  type: "having";
  conditions: FilterCondition[];
  logic: "and" | "or";
}

export type TransformStep =
  | FilterStep
  | SortStep
  | GroupByStep
  | AggregateStep
  | ComputedFieldStep
  | SelectFieldsStep
  | RenameFieldStep
  | LimitStep
  | TimeSeriesBucketStep
  | MergeStep
  | CustomExpressionStep
  | WindowFunctionStep
  | HavingStep;

export interface TransformPipeline {
  steps: TransformStep[];
}
