/**
 * SQL query execution via node-sql-parser → pipeline engine.
 *
 * Parses SQL into an AST, converts to TransformPipeline steps,
 * and executes through the existing pipeline engine.
 * Fully CSP-safe (no eval/new Function).
 */

import type { DataTable, NormalizedRecord, DataFieldDescriptor } from "@/core/types/common.js";
import type {
  TransformPipeline,
  TransformStep,
  FilterStep,
  SortStep,
  GroupByStep,
  SelectFieldsStep,
  LimitStep,
  HavingStep,
  FilterCondition,
  AggregationDef,
} from "@/core/types/transform.js";
import { executePipeline } from "./engine.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AstNode = any;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let parserInstance: any = null;

async function getParser() {
  if (!parserInstance) {
    const { Parser } = await import("node-sql-parser/build/mysql");
    parserInstance = new Parser();
  }
  return parserInstance;
}

/**
 * Execute a SQL query against named data sources.
 * Parses SQL → pipeline steps → runs through the existing engine.
 * Supports UNION ALL to combine multiple SELECTs.
 */
export async function executeSqlQuery(
  sql: string,
  sources: Map<string, DataTable>,
): Promise<DataTable> {
  const trimmed = sql.trim().replace(/;\s*$/, "");
  if (!trimmed) return { fields: {}, rows: [] };

  let ast: AstNode;
  try {
    const parser = await getParser();
    ast = parser.astify(trimmed);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`SQL syntax error: ${msg.split("\n")[0]}`);
  }

  const stmt = Array.isArray(ast) ? ast[0] : ast;
  if (!stmt || stmt.type !== "select") {
    throw new Error("Only SELECT queries are supported");
  }

  // Handle UNION ALL chains
  if (stmt._next) {
    return executeUnion(stmt, sources);
  }

  return executeSingleSelect(stmt, sources);
}

/** Execute a single SELECT statement */
async function executeSingleSelect(
  stmt: AstNode,
  sources: Map<string, DataTable>,
): Promise<DataTable> {
  const sourceMap = resolveFrom(stmt, sources);
  const { pipeline, postOps } = astToPipeline(stmt);
  let result = await executePipeline(sourceMap, pipeline);
  result = applyPostOps(result, postOps);
  return result;
}

/** Execute UNION / UNION ALL by running each SELECT and concatenating rows */
async function executeUnion(
  stmt: AstNode,
  sources: Map<string, DataTable>,
): Promise<DataTable> {
  const results: DataTable[] = [];
  let current: AstNode | null = stmt;

  while (current) {
    // Clone the statement without _next to execute it individually
    const single = { ...current, _next: undefined };
    const result = await executeSingleSelect(single, sources);
    results.push(result);
    current = current._next;
  }

  if (results.length === 0) return { fields: {}, rows: [] };

  // Merge: use first result's fields, concatenate all rows
  const merged: DataTable = {
    fields: { ...results[0]!.fields },
    rows: results.flatMap((r) => r.rows),
  };

  // Add any fields from subsequent selects that aren't in the first
  for (const r of results.slice(1)) {
    for (const [key, desc] of Object.entries(r.fields)) {
      if (!merged.fields[key]) merged.fields[key] = desc;
    }
  }

  return merged;
}

/**
 * Resolve FROM clause → source DataTables.
 * Maps SQL table names to the provided sources.
 */
function resolveFrom(stmt: AstNode, sources: Map<string, DataTable>): Map<string, DataTable> {
  const resolved = new Map<string, DataTable>();

  if (!stmt.from || stmt.from.length === 0) {
    // No FROM — use first source if only one exists
    if (sources.size === 1) {
      const [name, table] = sources.entries().next().value!;
      resolved.set(name, table);
    }
    return resolved;
  }

  for (const fromItem of stmt.from) {
    const tableName = fromItem.table;
    if (!tableName) continue;

    // Try exact match, then sanitized match
    let found: DataTable | undefined;
    let matchedAlias = tableName;

    for (const [alias, table] of sources) {
      if (alias === tableName || alias.replace(/[^a-zA-Z0-9_]/g, "_") === tableName) {
        found = table;
        matchedAlias = fromItem.as ?? alias;
        break;
      }
    }

    if (!found) {
      throw new Error(`Unknown table: ${tableName}`);
    }
    resolved.set(matchedAlias, found);
  }

  return resolved;
}

/** Post-processing operations applied after the pipeline (literals, renames) */
interface PostOps {
  literals: { field: string; value: string | number | boolean | null; type: DataFieldDescriptor["type"] }[];
  /** Ordered column mappings (source → output). Allows same source to appear multiple times. */
  columnMappings: { source: string; output: string }[];
  finalFields: string[] | null; // null = all fields, array = specific projection order
}

/**
 * Convert a parsed SELECT AST into a TransformPipeline + post-ops.
 */
function astToPipeline(stmt: AstNode): { pipeline: TransformPipeline; postOps: PostOps } {
  const steps: TransformStep[] = [];
  const hasGroupBy = stmt.groupby?.columns?.length > 0;

  // Analyze SELECT for aggregations, literals, column mappings
  const { selectFields, aggregations, selectAliases, literals, columnMappings, projectionOrder } =
    parseSelectColumns(stmt.columns, hasGroupBy);

  // WHERE → filter step
  if (stmt.where) {
    const conditions = astToConditions(stmt.where);
    if (conditions.length > 0) {
      steps.push({
        type: "filter",
        conditions,
        logic: "and",
      } as FilterStep);
    }
  }

  // GROUP BY + aggregations
  if (hasGroupBy || aggregations.length > 0) {
    const groupFields = hasGroupBy
      ? stmt.groupby.columns.map((col: AstNode) => col.column ?? col.value ?? String(col)).filter(Boolean)
      : [];
    steps.push({
      type: "group_by",
      groupFields,
      aggregations,
    } as GroupByStep);
  }

  // HAVING → filter on aggregated results
  if (stmt.having) {
    const conditions = astToConditions(stmt.having, selectAliases);
    if (conditions.length > 0) {
      steps.push({
        type: "having",
        conditions,
        logic: "and",
      } as HavingStep);
    }
  }

  // ORDER BY
  if (stmt.orderby && stmt.orderby.length > 0) {
    const sorts = stmt.orderby.map((o: AstNode) => ({
      field: resolveColumnName(o.expr, selectAliases),
      direction: (o.type?.toLowerCase() ?? "asc") as "asc" | "desc",
    }));
    steps.push({ type: "sort", sorts } as SortStep);
  }

  // SELECT field projection (only if specific fields, not *)
  if (selectFields.length > 0 && !aggregations.length) {
    steps.push({
      type: "select_fields",
      fields: selectFields,
    } as SelectFieldsStep);
  }

  // LIMIT
  if (stmt.limit) {
    const limitVal = stmt.limit.value;
    if (Array.isArray(limitVal) && limitVal.length > 0) {
      const count = limitVal[limitVal.length - 1]?.value ?? 1000;
      const offset = limitVal.length > 1 ? limitVal[0]?.value : undefined;
      steps.push({
        type: "limit",
        count,
        ...(offset ? { offset } : {}),
      } as LimitStep);
    }
  }

  return {
    pipeline: { steps },
    postOps: {
      literals,
      columnMappings,
      finalFields: projectionOrder.length > 0 ? projectionOrder : null,
    },
  };
}

/**
 * Apply post-pipeline operations: inject literal columns, rename/duplicate columns, reorder.
 */
function applyPostOps(table: DataTable, ops: PostOps): DataTable {
  let { fields, rows } = table;

  // Build output→source map from column mappings.
  // Unlike a flat rename map, this allows the same source column
  // to appear multiple times with different output names.
  const outputToSource = new Map<string, string>();
  for (const { source, output } of ops.columnMappings) {
    outputToSource.set(output, source);
  }

  // Inject literal columns
  if (ops.literals.length > 0) {
    const newFields = { ...fields };
    for (const lit of ops.literals) {
      newFields[lit.field] = { type: lit.type, label: lit.field };
    }
    rows = rows.map((row) => {
      const newRow = { ...row };
      for (const lit of ops.literals) {
        newRow[lit.field] = lit.value;
      }
      return newRow;
    });
    fields = newFields;
  }

  // Final field projection & ordering (with column mapping/renaming)
  if (ops.finalFields) {
    const orderedFields: Record<string, DataFieldDescriptor> = {};
    for (const f of ops.finalFields) {
      const src = outputToSource.get(f) ?? f;
      const srcDesc = fields[src] ?? fields[f];
      if (srcDesc) orderedFields[f] = { ...srcDesc, label: f };
    }
    rows = rows.map((row) => {
      const newRow: NormalizedRecord = {};
      for (const f of ops.finalFields!) {
        const src = outputToSource.get(f) ?? f;
        newRow[f] = row[src] ?? row[f] ?? null;
      }
      return newRow;
    });
    fields = orderedFields;
  } else if (ops.columnMappings.length > 0) {
    // No explicit projection but has renames — apply to all fields
    // Build last-wins rename map for this fallback case
    const renameMap: Record<string, string> = {};
    for (const { source, output } of ops.columnMappings) {
      renameMap[source] = output;
    }
    const newFields: Record<string, DataFieldDescriptor> = {};
    for (const [key, desc] of Object.entries(fields)) {
      const newKey = renameMap[key] ?? key;
      newFields[newKey] = { ...desc, label: newKey };
    }
    rows = rows.map((row) => {
      const newRow: NormalizedRecord = {};
      for (const key of Object.keys(row)) {
        const newKey = renameMap[key] ?? key;
        newRow[newKey] = row[key] ?? null;
      }
      return newRow;
    });
    fields = newFields;
  }

  return { fields, rows };
}

/**
 * Parse SELECT columns into field names, aggregations, literals, and renames.
 */
function parseSelectColumns(
  columns: AstNode,
  hasGroupBy: boolean,
): {
  selectFields: string[];
  aggregations: AggregationDef[];
  selectAliases: Map<string, string>;
  literals: PostOps["literals"];
  columnMappings: PostOps["columnMappings"];
  projectionOrder: string[];
} {
  const selectFields: string[] = [];
  const aggregations: AggregationDef[] = [];
  const selectAliases = new Map<string, string>();
  const literals: PostOps["literals"] = [];
  const columnMappings: PostOps["columnMappings"] = [];
  const projectionOrder: string[] = [];

  // SELECT *
  if (columns === "*" || !Array.isArray(columns)) {
    return { selectFields: [], aggregations, selectAliases, literals, columnMappings, projectionOrder: [] };
  }

  for (const col of columns) {
    const expr = col.expr;
    const alias = col.as;

    if (expr.type === "aggr_func") {
      const agg = parseAggregation(expr, alias);
      if (agg) {
        aggregations.push(agg);
        if (alias) selectAliases.set(alias, agg.outputField);
        projectionOrder.push(agg.outputField);
      }
    } else if (expr.type === "column_ref") {
      const fieldName = expr.column;
      if (fieldName === "*") continue;
      selectFields.push(fieldName);
      if (alias) {
        columnMappings.push({ source: fieldName, output: alias });
        selectAliases.set(alias, fieldName);
        projectionOrder.push(alias);
      } else {
        projectionOrder.push(fieldName);
      }
    } else if (
      expr.type === "single_quote_string" ||
      expr.type === "double_quote_string" ||
      expr.type === "string"
    ) {
      // String literal: 'Manual' AS institution
      const fieldName = alias ?? String(expr.value);
      literals.push({ field: fieldName, value: expr.value, type: "string" });
      projectionOrder.push(fieldName);
    } else if (expr.type === "number") {
      // Numeric literal: 0 AS balance
      const fieldName = alias ?? String(expr.value);
      literals.push({ field: fieldName, value: expr.value, type: "number" });
      projectionOrder.push(fieldName);
    } else if (expr.type === "bool") {
      const fieldName = alias ?? String(expr.value);
      literals.push({ field: fieldName, value: expr.value, type: "boolean" });
      projectionOrder.push(fieldName);
    } else if (expr.type === "null") {
      const fieldName = alias ?? "null";
      literals.push({ field: fieldName, value: null, type: "string" });
      projectionOrder.push(fieldName);
    }
  }

  return { selectFields, aggregations, selectAliases, literals, columnMappings, projectionOrder };
}

/**
 * Convert an aggr_func AST node to an AggregationDef.
 */
function parseAggregation(expr: AstNode, alias: string | null): AggregationDef | null {
  const funcName = expr.name?.toUpperCase();
  const argExpr = expr.args?.expr;
  const sourceField = argExpr?.column ?? argExpr?.value ?? "*";

  const opMap: Record<string, AggregationDef["operation"]> = {
    COUNT: "count",
    SUM: "sum",
    AVG: "avg",
    MIN: "min",
    MAX: "max",
    FIRST: "first",
    LAST: "last",
    MEDIAN: "median",
  };

  const operation = opMap[funcName];
  if (!operation) return null;

  const outputField = alias ?? `${funcName.toLowerCase()}_${sourceField}`;

  return {
    sourceField: sourceField === "*" ? sourceField : sourceField,
    operation,
    outputField,
    outputLabel: alias ?? outputField,
  };
}

/**
 * Convert a WHERE/HAVING AST expression into FilterConditions.
 */
function astToConditions(
  node: AstNode,
  aliases?: Map<string, string>,
): FilterCondition[] {
  if (!node) return [];

  // AND / OR — flatten into conditions
  if (node.type === "binary_expr" && (node.operator === "AND" || node.operator === "OR")) {
    return [...astToConditions(node.left, aliases), ...astToConditions(node.right, aliases)];
  }

  const condition = astToSingleCondition(node, aliases);
  return condition ? [condition] : [];
}

function astToSingleCondition(node: AstNode, aliases?: Map<string, string>): FilterCondition | null {
  if (node.type !== "binary_expr" && node.type !== "unary_expr") return null;

  // IS NULL / IS NOT NULL
  if (node.operator === "IS" && node.right?.type === "null") {
    return { field: resolveColumnName(node.left, aliases), operator: "is_null" };
  }
  if (node.operator === "IS NOT" && node.right?.type === "null") {
    return { field: resolveColumnName(node.left, aliases), operator: "is_not_null" };
  }

  // LIKE / NOT LIKE
  if (node.operator === "LIKE" || node.operator === "NOT LIKE") {
    const field = resolveColumnName(node.left, aliases);
    const pattern = extractLiteral(node.right);
    const str = String(pattern ?? "");
    const isNot = node.operator === "NOT LIKE";

    if (str.startsWith("%") && str.endsWith("%")) {
      return { field, operator: isNot ? "not_contains" : "contains", value: str.slice(1, -1) };
    }
    if (str.endsWith("%")) {
      return { field, operator: "starts_with", value: str.slice(0, -1) };
    }
    if (str.startsWith("%")) {
      return { field, operator: "ends_with", value: str.slice(1) };
    }
    return { field, operator: isNot ? "neq" : "eq", value: str };
  }

  // IN / NOT IN
  if (node.operator === "IN" || node.operator === "NOT IN") {
    const field = resolveColumnName(node.left, aliases);
    const vals = Array.isArray(node.right?.value)
      ? node.right.value.map(extractLiteral)
      : [];
    return {
      field,
      operator: node.operator === "IN" ? "in" : "not_in",
      values: vals.filter((v: unknown): v is string | number => v !== null && v !== undefined) as (string | number)[],
    };
  }

  // BETWEEN
  if (node.operator === "BETWEEN") {
    const field = resolveColumnName(node.left, aliases);
    const low = extractLiteral(node.right?.value?.[0]);
    const high = extractLiteral(node.right?.value?.[1]);
    return {
      field,
      operator: "between",
      values: [low, high].filter((v): v is string | number => v !== null && v !== undefined) as (string | number)[],
    };
  }

  // Comparison operators
  const opMap: Record<string, FilterCondition["operator"]> = {
    "=": "eq", "!=": "neq", "<>": "neq",
    ">": "gt", ">=": "gte",
    "<": "lt", "<=": "lte",
  };
  const op = opMap[node.operator];
  if (op) {
    return {
      field: resolveColumnName(node.left, aliases),
      operator: op,
      value: extractLiteral(node.right),
    };
  }

  return null;
}

function resolveColumnName(node: AstNode, aliases?: Map<string, string>): string {
  if (!node) return "";
  if (node.type === "column_ref") {
    const name = node.column;
    // If it's a SELECT alias, resolve to the underlying field
    if (aliases?.has(name)) return aliases.get(name)!;
    return name;
  }
  return String(node.value ?? "");
}

function extractLiteral(node: AstNode): string | number | boolean | null {
  if (!node) return null;
  if (node.type === "number") return node.value;
  if (node.type === "single_quote_string" || node.type === "string") return node.value;
  if (node.type === "double_quote_string") return node.value;
  if (node.type === "bool") return node.value;
  if (node.type === "null") return null;
  // Fallback
  if (node.value !== undefined) return node.value;
  return null;
}
