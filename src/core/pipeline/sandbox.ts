import type { NormalizedRecord } from "@/core/types/common.js";

const FORBIDDEN_TOKENS =
  /\b(import|require|eval|Function|window|document|globalThis|fetch|XMLHttpRequest|WebSocket|chrome|setTimeout|setInterval|__proto__|constructor|prototype)\b/;

export function evaluateExpression(
  expression: string,
  row: NormalizedRecord,
  rows: NormalizedRecord[],
  index: number,
): unknown {
  if (FORBIDDEN_TOKENS.test(expression)) {
    console.warn(`Expression contains forbidden token: ${expression}`);
    return null;
  }

  try {
    const fn = new Function(
      "row",
      "rows",
      "index",
      "Math",
      "Number",
      "String",
      "Date",
      "parseFloat",
      "parseInt",
      "Boolean",
      `"use strict"; return (${expression});`,
    );
    return fn(
      row,
      rows,
      index,
      Math,
      Number,
      String,
      Date,
      parseFloat,
      parseInt,
      Boolean,
    );
  } catch (e) {
    console.warn(`Expression evaluation failed: ${expression}`, e);
    return null;
  }
}
