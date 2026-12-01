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
import {
  compareValues,
  compareRowsBy,
  valuesEqual,
  keyOf,
  toLocalDate,
  isDateLike,
  parseDateLoose,
} from "./compare.js";

export { compareRowsBy };

export function executePipeline(
  sources: Map<string, DataTable>,
  pipeline: TransformPipeline,
): DataTable {
  const steps = pipeline?.steps ?? [];
  if (steps.length === 0) {
    if (sources.size === 0) return { fields: {}, rows: [] };
    if (sources.size === 1) return sources.values().next().value!;
    return unionAll(Array.from(sources.values()));
  }

  const [firstStep, ...rest] = steps;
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
    // push(...rows) overflows the call stack past ~100k rows (e.g. a long
    // Oura heart-rate window); a plain loop doesn't.
    for (const r of t.rows) rows.push(r);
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
    // Keys are normalized so a numeric id on one side matches the same id
    // as a string on the other (common when joining a manual dataset to
    // connector data). Null keys never match, as in SQL.
    const rightIndex = new Map<string, NormalizedRecord[]>();
    for (const row of right.rows) {
      const raw = row[step.joinConfig.rightField];
      if (raw === null || raw === undefined) continue;
      const key = keyOf(raw);
      const existing = rightIndex.get(key) ?? [];
      existing.push(row);
      rightIndex.set(key, existing);
    }

    const rows: NormalizedRecord[] = [];
    for (const leftRow of left.rows) {
      const rawKey = leftRow[step.joinConfig.leftField];
      const matches =
        rawKey === null || rawKey === undefined ? [] : rightIndex.get(keyOf(rawKey)) ?? [];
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
        left.rows
          .map((r) => r[step.joinConfig!.leftField])
          .filter((k) => k !== null && k !== undefined)
          .map((k) => keyOf(k)),
      );
      for (const rightRow of right.rows) {
        const key = rightRow[step.joinConfig.rightField];
        if (key === null || key === undefined || !leftKeys.has(keyOf(key))) {
          rows.push({ ...rightRow });
        }
      }
    }

    return { fields, rows };
  }

  return unionAll(Array.from(sources.values()));
}

function resolveFilterValue(
  v: string | number | boolean | null | undefined,
): string | number | boolean | null {
  if (typeof v === "string") return resolveDateMacro(v);
  return v ?? null;
}

type Scalar = string | number | boolean | null | undefined;
const DATE_ONLY_VALUE = /^\d{4}-\d{2}-\d{2}$/;

/** When `target` is a date-only string and `val` is a datetime string,
 *  reduce `val` to its local calendar day ("YYYY-MM-DD"); otherwise return
 *  `val` unchanged. */
function atDayGranularity(val: Scalar, target: Scalar): Scalar {
  if (typeof target !== "string" || !DATE_ONLY_VALUE.test(target)) return val;
  if (typeof val !== "string" || DATE_ONLY_VALUE.test(val) || !isDateLike(val)) return val;
  const t = parseDateLoose(val);
  if (Number.isNaN(t)) return val;
  const d = new Date(t);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function matchesCondition(
  row: NormalizedRecord,
  cond: FilterCondition,
): boolean {
  const rawVal = row[cond.field] ?? null;
  const target = resolveFilterValue(cond.value);
  // A date picked in the UI ("2026-11-30") against datetime data means "that
  // calendar day": compare at day granularity, so `= 2026-11-30` matches any
  // time that day and `<= 2026-11-30` includes the whole day.
  const val = atDayGranularity(rawVal, target);
  // Values typed into the UI arrive as strings; connector data is often
  // numeric or boolean. compareValues/valuesEqual coerce across those and
  // compare date-only vs datetime strings by timestamp (date-only = local
  // midnight), so `date >= {{today}}` matches today's "2026-11-30" rows.
  const cmp = () => compareValues(val, target);

  switch (cond.operator) {
    case "eq":
      return valuesEqual(val, target);
    case "neq":
      return !valuesEqual(val, target);
    case "gt": {
      const c = cmp();
      return c !== null && c > 0;
    }
    case "gte": {
      const c = cmp();
      return c !== null && c >= 0;
    }
    case "lt": {
      const c = cmp();
      return c !== null && c < 0;
    }
    case "lte": {
      const c = cmp();
      return c !== null && c <= 0;
    }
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
      return cond.values
        ? cond.values.some((v) => valuesEqual(val, resolveFilterValue(v)))
        : false;
    case "not_in":
      return cond.values
        ? !cond.values.some((v) => valuesEqual(val, resolveFilterValue(v)))
        : true;
    case "between": {
      if (!cond.values || cond.values.length < 2 || rawVal === null) return false;
      const loT = resolveFilterValue(cond.values[0]);
      const hiT = resolveFilterValue(cond.values[1]);
      const lo = compareValues(atDayGranularity(rawVal, loT), loT);
      const hi = compareValues(atDayGranularity(rawVal, hiT), hiT);
      return lo !== null && hi !== null && lo >= 0 && hi <= 0;
    }
    default:
      return true;
  }
}

function filterRows(
  table: DataTable,
  conditions: FilterCondition[] | undefined,
  logic: "and" | "or",
): DataTable {
  // A filter with no conditions is a no-op (an empty OR would otherwise
  // drop every row).
  if (!conditions || conditions.length === 0) return table;
  const rows = table.rows.filter((row) =>
    logic === "or"
      ? conditions.some((c) => matchesCondition(row, c))
      : conditions.every((c) => matchesCondition(row, c)),
  );
  return { fields: table.fields, rows };
}

function executeFilter(table: DataTable, step: FilterStep): DataTable {
  return filterRows(table, step.conditions, step.logic);
}

function executeSort(table: DataTable, step: SortStep): DataTable {
  if (!step.sorts || step.sorts.length === 0) return table;
  // Array.prototype.sort is stable, so ties keep their input order.
  const rows = [...table.rows].sort((a, b) => compareRowsBy(a, b, step.sorts));
  return { fields: table.fields, rows };
}

/** Trim binary floating-point noise (0.1 + 0.2) without losing precision
 *  anyone would display. */
function roundFloat(n: number): number {
  if (!Number.isFinite(n) || Number.isInteger(n)) return n;
  return Math.round(n * 1e10) / 1e10;
}

export function computeAggregation(
  rows: NormalizedRecord[],
  agg: AggregationDef,
): string | number | boolean | null {
  const vals = rows
    .map((r) => r[agg.sourceField])
    .filter((v): v is string | number | boolean => v !== null && v !== undefined);

  switch (agg.operation) {
    case "count":
      return rows.length;
    case "count_distinct":
      return new Set(vals.map((v) => keyOf(v))).size;
    case "sum":
      return roundFloat(vals.reduce<number>((s, v) => s + (Number(v) || 0), 0));
    case "avg": {
      const nums = vals.map(Number).filter((n) => !isNaN(n));
      // No values → null (renders as "—"), not a fabricated 0.
      return nums.length > 0 ? roundFloat(nums.reduce((s, n) => s + n, 0) / nums.length) : null;
    }
    case "min":
      return vals.length > 0
        ? vals.reduce((m, v) => ((compareValues(v, m) ?? 0) < 0 ? v : m), vals[0]!)
        : null;
    case "max":
      return vals.length > 0
        ? vals.reduce((m, v) => ((compareValues(v, m) ?? 0) > 0 ? v : m), vals[0]!)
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

/**
 * Output field descriptor for an aggregation. Counts are plain numbers;
 * sums/averages/percentiles keep a currency source's formatting; min/max/
 * first/last keep the source type entirely (min of a date is a date, first
 * of a name is text) so displays don't format them as numbers.
 */
export function aggregationOutputDescriptor(
  agg: AggregationDef,
  inputFields: Record<string, DataFieldDescriptor>,
): DataFieldDescriptor {
  const label = agg.outputLabel ?? agg.outputField;
  const src = inputFields[agg.sourceField];
  switch (agg.operation) {
    case "count":
    case "count_distinct":
      return { type: "number", label };
    case "min":
    case "max":
    case "first":
    case "last":
      return src ? { ...src, label } : { type: "number", label };
    default:
      return src?.type === "currency" ? { ...src, label } : { type: "number", label };
  }
}

function executeGroupBy(table: DataTable, step: GroupByStep): DataTable {
  const groupFields = step.groupFields ?? [];
  const aggregations = step.aggregations ?? [];
  const groups = new Map<string, NormalizedRecord[]>();
  for (const row of table.rows) {
    // keyOf keeps null distinct from "" and avoids "a||b" separator clashes
    const key = groupFields.map((f) => keyOf(row[f])).join("\u0001");
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }

  const fields: Record<string, DataFieldDescriptor> = {};
  for (const f of groupFields) {
    if (table.fields[f]) fields[f] = table.fields[f];
  }
  for (const agg of aggregations) {
    fields[agg.outputField] = aggregationOutputDescriptor(agg, table.fields);
  }

  // Aggregating with no GROUP BY fields over zero rows still yields one row
  // (COUNT = 0, SUM = 0, AVG = null), like SQL.
  if (groupFields.length === 0 && groups.size === 0 && aggregations.length > 0) {
    groups.set("", []);
  }

  const rows: NormalizedRecord[] = [];
  for (const [, groupRows] of groups) {
    const row: NormalizedRecord = {};
    for (const f of groupFields) {
      row[f] = groupRows[0]?.[f] ?? null;
    }
    for (const agg of aggregations) {
      row[agg.outputField] = computeAggregation(groupRows, agg);
    }
    rows.push(row);
  }

  return { fields, rows };
}

function executeAggregate(table: DataTable, step: AggregateStep): DataTable {
  const fields: Record<string, DataFieldDescriptor> = {};
  const row: NormalizedRecord = {};
  for (const agg of step.aggregations ?? []) {
    fields[agg.outputField] = aggregationOutputDescriptor(agg, table.fields);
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
    [step.outputField]: toScalar(evaluateExpression(step.expression, row, table.rows, index)),
  }));
  return { fields, rows };
}

/** Records must stay flat: coerce expression results that aren't scalars
 *  (arrays, objects, NaN, undefined) into something a display can render. */
function toScalar(v: unknown): string | number | boolean | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" || typeof v === "boolean") return v;
  try {
    return JSON.stringify(v);
  } catch {
    return null;
  }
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
  const start = Math.max(0, Number(step.offset) || 0);
  const count = Number(step.count);
  // A missing/invalid count means "no limit" rather than "no rows".
  if (step.count == null || !Number.isFinite(count) || count < 0) {
    return { fields: table.fields, rows: table.rows.slice(start) };
  }
  return { fields: table.fields, rows: table.rows.slice(start, start + count) };
}

// ─── Time-series bucketing ─────────────────────────────

type Bucket = TimeSeriesBucketStep["bucket"];

function bucketStart(d: Date, bucket: Bucket): Date {
  switch (bucket) {
    case "hour":
      return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours());
    case "day":
      return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    case "week":
      return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay());
    case "month":
      return new Date(d.getFullYear(), d.getMonth(), 1);
    case "quarter":
      return new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1);
    case "year":
      return new Date(d.getFullYear(), 0, 1);
    default:
      return d;
  }
}

function nextBucket(d: Date, bucket: Bucket): Date {
  switch (bucket) {
    case "hour":
      return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1);
    case "day":
      return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    case "week":
      return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7);
    case "month":
      return new Date(d.getFullYear(), d.getMonth() + 1, 1);
    case "quarter":
      return new Date(d.getFullYear(), d.getMonth() + 3, 1);
    case "year":
      return new Date(d.getFullYear() + 1, 0, 1);
    default:
      return new Date(d.getTime() + 86_400_000);
  }
}

function bucketLabel(d: Date, bucket: Bucket): string {
  switch (bucket) {
    case "hour":
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:00`;
    case "day":
    case "week":
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    case "month":
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    case "quarter":
      return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
    case "year":
      return `${d.getFullYear()}`;
    default:
      return d.toISOString();
  }
}

/** Value an aggregation takes over an empty (gap-filled) bucket. */
function emptyBucketValue(agg: AggregationDef): number | null {
  return agg.operation === "count" || agg.operation === "count_distinct" || agg.operation === "sum"
    ? 0
    : null;
}

const MAX_FILLED_BUCKETS = 5000;

function executeTimeSeriesBucket(
  table: DataTable,
  step: TimeSeriesBucketStep,
): DataTable {
  // Date-only values ("2026-11-30") are read as local midnight. Parsing them
  // as UTC (what `new Date("2026-11-30")` does) shifted every daily bucket
  // back a day for anyone west of Greenwich.
  const groups = new Map<string, { start: number; rows: NormalizedRecord[] }>();
  const unknown: NormalizedRecord[] = [];
  for (const row of table.rows) {
    const d = toLocalDate(row[step.dateField] ?? null);
    if (isNaN(d.getTime())) {
      unknown.push(row);
      continue;
    }
    const start = bucketStart(d, step.bucket);
    const label = bucketLabel(start, step.bucket);
    const group = groups.get(label) ?? { start: start.getTime(), rows: [] };
    group.rows.push(row);
    groups.set(label, group);
  }

  const fields: Record<string, DataFieldDescriptor> = {
    [step.bucketField]: { type: "string", label: step.bucketField },
  };
  for (const agg of step.aggregations) {
    fields[agg.outputField] = aggregationOutputDescriptor(agg, table.fields);
  }

  // Chronological order regardless of input order
  const ordered = [...groups.entries()].sort((a, b) => a[1].start - b[1].start);

  const rows: NormalizedRecord[] = [];
  const pushBucket = (label: string, groupRows: NormalizedRecord[] | null) => {
    const row: NormalizedRecord = { [step.bucketField]: label };
    for (const agg of step.aggregations) {
      row[agg.outputField] = groupRows ? computeAggregation(groupRows, agg) : emptyBucketValue(agg);
    }
    rows.push(row);
  };

  if (step.fillGaps && ordered.length > 1) {
    // Emit every bucket between the first and last so charts show real gaps
    // (zero steps on a rest day) instead of silently joining across them.
    const last = ordered[ordered.length - 1]![1].start;
    let cursor = new Date(ordered[0]![1].start);
    let guard = 0;
    while (cursor.getTime() <= last && guard < MAX_FILLED_BUCKETS) {
      const label = bucketLabel(cursor, step.bucket);
      pushBucket(label, groups.get(label)?.rows ?? null);
      cursor = nextBucket(cursor, step.bucket);
      guard++;
    }
  } else {
    for (const [label, group] of ordered) pushBucket(label, group.rows);
  }

  if (unknown.length > 0) pushBucket("unknown", unknown);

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
      [step.outputField!]: toScalar(evaluateExpression(step.expression, row, table.rows, index)),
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
      // Keep only object rows — a table expression returning numbers or
      // strings would otherwise hand displays non-record "rows".
      const rows = result.filter(
        (r): r is NormalizedRecord => typeof r === "object" && r !== null && !Array.isArray(r),
      );
      return { fields: table.fields, rows };
    }
  }

  return table;
}

function percentile(
  vals: (string | number | boolean | null)[],
  p: number,
): number | null {
  const nums = vals.map(Number).filter((n) => !isNaN(n)).sort((a, b) => a - b);
  if (nums.length === 0) return null;
  const idx = (nums.length - 1) * p;
  const lower = Math.floor(idx);
  const upper = Math.ceil(idx);
  if (lower === upper) return nums[lower]!;
  return roundFloat(nums[lower]! + (nums[upper]! - nums[lower]!) * (idx - lower));
}

function executeHaving(table: DataTable, step: HavingStep): DataTable {
  return filterRows(table, step.conditions, step.logic);
}

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}
