/**
 * Window function execution for the pipeline engine.
 */

import type { DataTable, NormalizedRecord, DataFieldDescriptor } from "@/core/types/common.js";
import type { WindowFunctionStep } from "@/core/types/transform.js";
import { compareRowsBy, keyOf } from "./compare.js";

/** Output descriptor: lag/lead return the source column's values, so they
 *  keep its type (a lagged date is still a date); the rest are numeric. */
export function windowOutputDescriptor(
  step: WindowFunctionStep,
  inputFields: Record<string, DataFieldDescriptor>,
): DataFieldDescriptor {
  const label = step.outputLabel ?? step.outputField;
  const src = inputFields[step.sourceField];
  if ((step.function === "lag" || step.function === "lead") && src) {
    return { ...src, label };
  }
  if ((step.function === "running_total" || step.function === "moving_avg") && src?.type === "currency") {
    return { ...src, label };
  }
  return { type: "number", label };
}

export function executeWindowFunction(
  table: DataTable,
  step: WindowFunctionStep,
): DataTable {
  const fields: Record<string, DataFieldDescriptor> = {
    ...table.fields,
    [step.outputField]: windowOutputDescriptor(step, table.fields),
  };

  // Sort rows if orderBy specified
  let rows = [...table.rows];
  if (step.orderBy && step.orderBy.length > 0) {
    rows.sort((a, b) => compareRowsBy(a, b, step.orderBy!));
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
    const key = partitionBy.map((f) => keyOf(row[f])).join("");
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
      const windowSize = Math.max(1, Math.floor(Number(step.windowSize) || 3));
      return partition.map((row, i) => {
        const start = Math.max(0, i - windowSize + 1);
        // Skip missing values instead of averaging them in as zeros — a
        // night without sleep data shouldn't drag the 7-day average down.
        const nums = partition
          .slice(start, i + 1)
          .map((r) => r[step.sourceField])
          .filter((v) => v !== null && v !== undefined && v !== "")
          .map(Number)
          .filter((n) => !isNaN(n));
        const avg = nums.length > 0 ? nums.reduce((s, n) => s + n, 0) / nums.length : null;
        return {
          ...row,
          [step.outputField]: avg === null ? null : Math.round(avg * 100) / 100,
        };
      });
    }

    case "lag": {
      const offset = Math.max(1, Math.floor(Number(step.windowSize) || 1));
      return partition.map((row, i) => ({
        ...row,
        [step.outputField]: i >= offset
          ? partition[i - offset]![step.sourceField] ?? null
          : null,
      }));
    }

    case "lead": {
      const offset = Math.max(1, Math.floor(Number(step.windowSize) || 1));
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
