/**
 * Window function execution for the pipeline engine.
 */

import type { DataTable, NormalizedRecord, DataFieldDescriptor } from "@/core/types/common.js";
import type { WindowFunctionStep } from "@/core/types/transform.js";

export function executeWindowFunction(
  table: DataTable,
  step: WindowFunctionStep,
): DataTable {
  const fields: Record<string, DataFieldDescriptor> = {
    ...table.fields,
    [step.outputField]: {
      type: "number",
      label: step.outputLabel ?? step.outputField,
    },
  };

  // Sort rows if orderBy specified
  let rows = [...table.rows];
  if (step.orderBy && step.orderBy.length > 0) {
    rows.sort((a, b) => {
      for (const { field, direction } of step.orderBy!) {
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
  }

  // Partition rows
  const partitions = partitionRows(rows, step.partitionBy);

  // Apply window function to each partition
  const resultRows: NormalizedRecord[] = [];
  for (const partition of partitions) {
    const computed = applyWindowFunction(partition, step);
    resultRows.push(...computed);
  }

  return { fields, rows: resultRows };
}

function partitionRows(
  rows: NormalizedRecord[],
  partitionBy?: string[],
): NormalizedRecord[][] {
  if (!partitionBy || partitionBy.length === 0) {
    return [rows];
  }
  const groups = new Map<string, NormalizedRecord[]>();
  for (const row of rows) {
    const key = partitionBy.map((f) => String(row[f] ?? "")).join("||");
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return Array.from(groups.values());
}

function applyWindowFunction(
  partition: NormalizedRecord[],
  step: WindowFunctionStep,
): NormalizedRecord[] {
  switch (step.function) {
    case "row_number":
      return partition.map((row, i) => ({
        ...row,
        [step.outputField]: i + 1,
      }));

    case "rank": {
      let rank = 1;
      return partition.map((row, i) => {
        if (i > 0) {
          const prev = partition[i - 1]!;
          if (row[step.sourceField] !== prev[step.sourceField]) {
            rank = i + 1;
          }
        }
        return { ...row, [step.outputField]: rank };
      });
    }

    case "running_total": {
      let total = 0;
      return partition.map((row) => {
        total += Number(row[step.sourceField]) || 0;
        return { ...row, [step.outputField]: Math.round(total * 100) / 100 };
      });
    }

    case "moving_avg": {
      const windowSize = step.windowSize ?? 3;
      return partition.map((row, i) => {
        const start = Math.max(0, i - windowSize + 1);
        const window = partition.slice(start, i + 1);
        const nums = window.map((r) => Number(r[step.sourceField]) || 0);
        const avg = nums.reduce((s, n) => s + n, 0) / nums.length;
        return { ...row, [step.outputField]: Math.round(avg * 100) / 100 };
      });
    }

    case "lag": {
      const offset = step.windowSize ?? 1;
      return partition.map((row, i) => ({
        ...row,
        [step.outputField]: i >= offset
          ? partition[i - offset]![step.sourceField] ?? null
          : null,
      }));
    }

    case "lead": {
      const offset = step.windowSize ?? 1;
      return partition.map((row, i) => ({
        ...row,
        [step.outputField]: i + offset < partition.length
          ? partition[i + offset]![step.sourceField] ?? null
          : null,
      }));
    }

    case "percent_of_total": {
      const total = partition.reduce(
        (s, r) => s + (Number(r[step.sourceField]) || 0),
        0,
      );
      return partition.map((row) => {
        const val = Number(row[step.sourceField]) || 0;
        const pct = total !== 0 ? Math.round((val / total) * 10000) / 100 : 0;
        return { ...row, [step.outputField]: pct };
      });
    }

    default:
      return partition.map((row) => ({
        ...row,
        [step.outputField]: null,
      }));
  }
}
