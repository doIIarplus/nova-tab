import type { DataTable, NormalizedRecord, DataFieldDescriptor } from "@/core/types/common.js";
import type {
  TransformPipeline,
  TransformStep,
  FilterStep,
  SortStep,
  GroupByStep,
  AggregateStep,
  ComputedFieldStep,
  SelectFieldsStep,
  RenameFieldStep,
  LimitStep,
  TimeSeriesBucketStep,
  MergeStep,
  CustomExpressionStep,
  WindowFunctionStep,
  HavingStep,
  FilterCondition,
  AggregationDef,
} from "@/core/types/transform.js";
import { resolveDateMacro } from "./date-macros.js";
import { evaluateExpression } from "./sandbox.js";
import { executeWindowFunction } from "./window-functions.js";

export function executePipeline(
  sources: Map<string, DataTable>,
  pipeline: TransformPipeline,
): DataTable {
  if (pipeline.steps.length === 0) {
    if (sources.size === 0) return { fields: {}, rows: [] };
    if (sources.size === 1) return sources.values().next().value!;
    return unionAll(Array.from(sources.values()));
  }

  const [firstStep, ...rest] = pipeline.steps;
  let current: DataTable;

  if (firstStep!.type === "merge") {
    current = executeMerge(sources, firstStep as MergeStep);
  } else if (sources.size === 1) {
    current = { ...sources.values().next().value! };
    current = executeStep(current, firstStep!);
  } else {
    current = unionAll(Array.from(sources.values()));
    current = executeStep(current, firstStep!);
  }

  for (const step of rest) {
    current = executeStep(current, step);
  }

  return current;
}

function executeStep(table: DataTable, step: TransformStep): DataTable {
  switch (step.type) {
    case "filter":
      return executeFilter(table, step);
    case "sort":
      return executeSort(table, step);
    case "group_by":
      return executeGroupBy(table, step);
    case "aggregate":
      return executeAggregate(table, step);
    case "computed_field":
      return executeComputedField(table, step);
    case "select_fields":
      return executeSelectFields(table, step);
    case "rename_field":
      return executeRenameField(table, step);
    case "limit":
      return executeLimit(table, step);
    case "time_series_bucket":
      return executeTimeSeriesBucket(table, step);
    case "custom_expression":
      return executeCustomExpression(table, step);
    case "window_function":
      return executeWindowFunction(table, step as WindowFunctionStep);
    case "having":
      return executeHaving(table, step as HavingStep);
    case "merge":
      return table;
    default:
      console.warn(`Unknown transform step type: ${(step as TransformStep).type}`);
      return table;
  }
}

function unionAll(tables: DataTable[]): DataTable {
  const fields: Record<string, DataFieldDescriptor> = {};
  const rows: NormalizedRecord[] = [];
  for (const t of tables) {
    Object.assign(fields, t.fields);
    rows.push(...t.rows);
  }
  return { fields, rows };
}

function executeMerge(
  sources: Map<string, DataTable>,
  step: MergeStep,
): DataTable {
  if (step.strategy === "union") {
    return unionAll(Array.from(sources.values()));
  }

  if (step.strategy === "join" && step.joinConfig) {
    const left = sources.get(step.joinConfig.leftSource);
    const right = sources.get(step.joinConfig.rightSource);
    if (!left || !right) return unionAll(Array.from(sources.values()));

    const fields = { ...left.fields, ...right.fields };
    const rightIndex = new Map<unknown, NormalizedRecord[]>();
    for (const row of right.rows) {
      const key = row[step.joinConfig.rightField];
      const existing = rightIndex.get(key) ?? [];
      existing.push(row);
      rightIndex.set(key, existing);
    }

    const rows: NormalizedRecord[] = [];
    for (const leftRow of left.rows) {
      const key = leftRow[step.joinConfig.leftField];
      const matches = rightIndex.get(key) ?? [];
      if (matches.length > 0) {
        for (const rightRow of matches) {
          rows.push({ ...leftRow, ...rightRow });
        }
      } else if (
        step.joinConfig.joinType === "left" ||
        step.joinConfig.joinType === "full"
      ) {
        rows.push({ ...leftRow });
      }
    }

    if (
      step.joinConfig.joinType === "right" ||
      step.joinConfig.joinType === "full"
    ) {
      const leftKeys = new Set(
        left.rows.map((r) => r[step.joinConfig!.leftField]),
      );
      for (const rightRow of right.rows) {
        const key = rightRow[step.joinConfig.rightField];
        if (!leftKeys.has(key)) {
          rows.push({ ...rightRow });
        }
      }
    }

    return { fields, rows };
  }

  return unionAll(Array.from(sources.values()));
}

function matchesCondition(
  row: NormalizedRecord,
  cond: FilterCondition,
): boolean {
  const val = row[cond.field] ?? null;
  const target = typeof cond.value === "string"
    ? resolveDateMacro(cond.value)
    : cond.value ?? null;

  switch (cond.operator) {
    case "eq":
      return val === target;
    case "neq":
      return val !== target;
    case "gt":
      return val !== null && target !== null && val > target;
    case "gte":
      return val !== null && target !== null && val >= target;
    case "lt":
      return val !== null && target !== null && val < target;
    case "lte":
      return val !== null && target !== null && val <= target;
    case "contains":
      return typeof val === "string" && typeof target === "string" && val.includes(target);
    case "not_contains":
      return typeof val === "string" && typeof target === "string" && !val.includes(target);
    case "starts_with":
      return typeof val === "string" && typeof target === "string" && val.startsWith(target);
    case "ends_with":
      return typeof val === "string" && typeof target === "string" && val.endsWith(target);
    case "is_null":
      return val === null;
    case "is_not_null":
      return val !== null;
    case "in":
      return cond.values ? cond.values.includes(val as string | number) : false;
    case "not_in":
      return cond.values ? !cond.values.includes(val as string | number) : true;
    case "between":
      return (
        cond.values !== undefined &&
        cond.values.length >= 2 &&
        val !== null &&
        val >= cond.values[0]! &&
        val <= cond.values[1]!
      );
    default:
      return true;
  }
}

function executeFilter(table: DataTable, step: FilterStep): DataTable {
  const rows = table.rows.filter((row) => {
    const results = step.conditions.map((c) => matchesCondition(row, c));
    return step.logic === "and"
      ? results.every(Boolean)
      : results.some(Boolean);
  });
  return { fields: table.fields, rows };
}

function executeSort(table: DataTable, step: SortStep): DataTable {
  const rows = [...table.rows].sort((a, b) => {
    for (const { field, direction } of step.sorts) {
      const av = a[field];
      const bv = b[field];
      if (av === bv) continue;
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      const cmp = av < bv ? -1 : 1;
      return direction === "asc" ? cmp : -cmp;
    }
    return 0;
  });
  return { fields: table.fields, rows };
}

function computeAggregation(
  rows: NormalizedRecord[],
  agg: AggregationDef,
): string | number | boolean | null {
  const vals = rows
    .map((r) => r[agg.sourceField])
    .filter((v) => v !== null && v !== undefined);

  switch (agg.operation) {
    case "count":
      return rows.length;
    case "count_distinct":
      return new Set(vals).size;
    case "sum":
      return vals.reduce((s, v) => (s as number) + (Number(v) || 0), 0) as number;
    case "avg": {
      const nums = vals.map(Number).filter((n) => !isNaN(n));
      return nums.length > 0 ? nums.reduce((s, n) => s + n, 0) / nums.length : 0;
    }
    case "min":
      return vals.length > 0
        ? vals.reduce((m, v) => (v < m! ? v : m), vals[0]!)
        : null;
    case "max":
      return vals.length > 0
        ? vals.reduce((m, v) => (v > m! ? v : m), vals[0]!)
        : null;
    case "first":
      return vals[0] ?? null;
    case "last":
      return vals[vals.length - 1] ?? null;
    case "median":
    case "p50":
      return percentile(vals, 0.5);
    case "p95":
      return percentile(vals, 0.95);
    case "p99":
      return percentile(vals, 0.99);
    default:
      return null;
  }
}

function executeGroupBy(table: DataTable, step: GroupByStep): DataTable {
  const groups = new Map<string, NormalizedRecord[]>();
  for (const row of table.rows) {
    const key = step.groupFields.map((f) => String(row[f] ?? "")).join("||");
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }

  const fields: Record<string, DataFieldDescriptor> = {};
  for (const f of step.groupFields) {
    if (table.fields[f]) fields[f] = table.fields[f];
  }
  for (const agg of step.aggregations) {
    fields[agg.outputField] = {
      type: "number",
      label: agg.outputLabel ?? agg.outputField,
    };
  }

  const rows: NormalizedRecord[] = [];
  for (const [, groupRows] of groups) {
    const row: NormalizedRecord = {};
    for (const f of step.groupFields) {
      row[f] = groupRows[0]![f] ?? null;
    }
    for (const agg of step.aggregations) {
      row[agg.outputField] = computeAggregation(groupRows, agg);
    }
    rows.push(row);
  }

  return { fields, rows };
}

function executeAggregate(table: DataTable, step: AggregateStep): DataTable {
  const fields: Record<string, DataFieldDescriptor> = {};
  const row: NormalizedRecord = {};
  for (const agg of step.aggregations) {
    fields[agg.outputField] = {
      type: "number",
      label: agg.outputLabel ?? agg.outputField,
    };
    row[agg.outputField] = computeAggregation(table.rows, agg);
  }
  return { fields, rows: [row] };
}

function executeComputedField(
  table: DataTable,
  step: ComputedFieldStep,
): DataTable {
  const fields = {
    ...table.fields,
    [step.outputField]: {
      type: step.outputType,
      label: step.outputLabel,
    },
  };
  const rows = table.rows.map((row, index) => ({
    ...row,
    [step.outputField]: evaluateExpression(
      step.expression,
      row,
      table.rows,
      index,
    ) as string | number | boolean | null,
  }));
  return { fields, rows };
}

function executeSelectFields(
  table: DataTable,
  step: SelectFieldsStep,
): DataTable {
  const fields: Record<string, DataFieldDescriptor> = {};
  for (const f of step.fields) {
    if (table.fields[f]) fields[f] = table.fields[f];
  }
  const rows = table.rows.map((row) => {
    const newRow: NormalizedRecord = {};
    for (const f of step.fields) {
      newRow[f] = row[f] ?? null;
    }
    return newRow;
  });
  return { fields, rows };
}

function executeRenameField(
  table: DataTable,
  step: RenameFieldStep,
): DataTable {
  const fields: Record<string, DataFieldDescriptor> = {};
  for (const [key, desc] of Object.entries(table.fields)) {
    const newKey = step.renames[key] ?? key;
    fields[newKey] = desc;
  }
  const rows = table.rows.map((row) => {
    const newRow: NormalizedRecord = {};
    for (const [key, val] of Object.entries(row)) {
      const newKey = step.renames[key] ?? key;
      newRow[newKey] = val;
    }
    return newRow;
  });
  return { fields, rows };
}

function executeLimit(table: DataTable, step: LimitStep): DataTable {
  const start = step.offset ?? 0;
  return { fields: table.fields, rows: table.rows.slice(start, start + step.count) };
}

function executeTimeSeriesBucket(
  table: DataTable,
  step: TimeSeriesBucketStep,
): DataTable {
  const bucketFn = (dateStr: string | number | boolean | null): string => {
    if (dateStr === null || dateStr === undefined) return "unknown";
    const d = new Date(String(dateStr));
    if (isNaN(d.getTime())) return "unknown";

    switch (step.bucket) {
      case "hour":
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:00`;
      case "day":
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      case "week": {
        const weekStart = new Date(d);
        weekStart.setDate(d.getDate() - d.getDay());
        return `${weekStart.getFullYear()}-${pad(weekStart.getMonth() + 1)}-${pad(weekStart.getDate())}`;
      }
      case "month":
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
      case "quarter":
        return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
      case "year":
        return `${d.getFullYear()}`;
      default:
        return String(dateStr);
    }
  };

  const groups = new Map<string, NormalizedRecord[]>();
  for (const row of table.rows) {
    const bucket = bucketFn(row[step.dateField] ?? null);
    const group = groups.get(bucket) ?? [];
    group.push(row);
    groups.set(bucket, group);
  }

  const fields: Record<string, DataFieldDescriptor> = {
    [step.bucketField]: { type: "string", label: step.bucketField },
  };
  for (const agg of step.aggregations) {
    fields[agg.outputField] = {
      type: "number",
      label: agg.outputLabel ?? agg.outputField,
    };
  }

  const rows: NormalizedRecord[] = [];
  for (const [bucket, groupRows] of groups) {
    const row: NormalizedRecord = { [step.bucketField]: bucket };
    for (const agg of step.aggregations) {
      row[agg.outputField] = computeAggregation(groupRows, agg);
    }
    rows.push(row);
  }

  return { fields, rows };
}

function executeCustomExpression(
  table: DataTable,
  step: CustomExpressionStep,
): DataTable {
  if (step.scope === "row" && step.outputField) {
    const fields = {
      ...table.fields,
      [step.outputField]: {
        type: step.outputType ?? ("string" as const),
        label: step.outputLabel ?? step.outputField,
      },
    };
    const rows = table.rows.map((row, index) => ({
      ...row,
      [step.outputField!]: evaluateExpression(
        step.expression,
        row,
        table.rows,
        index,
      ) as string | number | boolean | null,
    }));
    return { fields, rows };
  }

  if (step.scope === "table") {
    const result = evaluateExpression(
      step.expression,
      table.rows[0] ?? {},
      table.rows,
      0,
    );
    if (Array.isArray(result)) {
      return { fields: table.fields, rows: result as NormalizedRecord[] };
    }
  }

  return table;
}

function percentile(
  vals: (string | number | boolean | null)[],
  p: number,
): number {
  const nums = vals.map(Number).filter((n) => !isNaN(n)).sort((a, b) => a - b);
  if (nums.length === 0) return 0;
  const idx = (nums.length - 1) * p;
  const lower = Math.floor(idx);
  const upper = Math.ceil(idx);
  if (lower === upper) return nums[lower]!;
  return nums[lower]! + (nums[upper]! - nums[lower]!) * (idx - lower);
}

function executeHaving(table: DataTable, step: HavingStep): DataTable {
  const rows = table.rows.filter((row) => {
    const results = step.conditions.map((c) => matchesCondition(row, c));
    return step.logic === "and"
      ? results.every(Boolean)
      : results.some(Boolean);
  });
  return { fields: table.fields, rows };
}

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}
