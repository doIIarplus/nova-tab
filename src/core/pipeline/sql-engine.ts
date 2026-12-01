/**
 * SQL query execution via node-sql-parser.
 *
 * Parses SQL into an AST and evaluates it against named in-memory tables.
 * Grouping/aggregation reuses the pipeline engine's group_by step; WHERE,
 * HAVING, computed SELECT expressions and ORDER BY expressions are evaluated
 * directly from the AST so nested AND/OR/NOT logic is honoured exactly.
 * Fully CSP-safe (no eval/new Function).
 *
 * Supported: SELECT [DISTINCT] columns / literals / expressions / aggregates,
 * FROM (single table, or several tables unioned), WHERE, GROUP BY (columns,
 * select aliases or expressions), HAVING, ORDER BY (columns, aliases,
 * positions, aggregates, expressions), LIMIT n [OFFSET m] / LIMIT m, n,
 * UNION [ALL]. A curated set of scalar functions is supported (see
 * `callFunction`); anything else raises a clear "Unsupported" error instead
 * of being silently ignored.
 */

import type { DataTable, NormalizedRecord, DataFieldDescriptor } from "@/core/types/common.js";
import type { GroupByStep, AggregationDef } from "@/core/types/transform.js";
import { executePipeline } from "./engine.js";
import { resolveDateMacro } from "./date-macros.js";
import {
  compareValues,
  compareRowsBy,
  valuesEqual,
  keyOf,
  toLocalDate,
} from "./compare.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AstNode = any;
type Scalar = string | number | boolean | null;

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
 * Supports UNION / UNION ALL to combine multiple SELECTs.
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
  normalizeExtraAggregates(stmt);

  if (stmt._next) {
    return executeUnion(stmt, sources);
  }

  return executeSingleSelect(stmt, sources);
}

/** Execute UNION / UNION ALL by running each SELECT and concatenating rows.
 *  Plain UNION removes duplicate rows, as in SQL. */
async function executeUnion(
  stmt: AstNode,
  sources: Map<string, DataTable>,
): Promise<DataTable> {
  const results: DataTable[] = [];
  let dedupe = false;
  let current: AstNode | null = stmt;

  while (current) {
    const single = { ...current, _next: undefined };
    results.push(await executeSingleSelect(single, sources));
    const op = String(current.set_op ?? "").toLowerCase();
    if (current._next && (op === "union" || op === "union distinct")) dedupe = true;
    current = current._next;
  }

  if (results.length === 0) return { fields: {}, rows: [] };

  // Use the first result's fields, then add any fields only later selects have
  const fields: Record<string, DataFieldDescriptor> = { ...results[0]!.fields };
  for (const r of results.slice(1)) {
    for (const [key, desc] of Object.entries(r.fields)) {
      if (!fields[key]) fields[key] = desc;
    }
  }
  let rows: NormalizedRecord[] = [];
  for (const r of results) for (const row of r.rows) rows.push(row);
  if (dedupe) rows = distinctRows(rows);

  return { fields, rows };
}

// ─── Single SELECT ─────────────────────────────────────

interface AggSpec {
  def: AggregationDef;
  hidden: boolean;
}

interface SelectContext {
  /** select alias → its expression (lets WHERE/GROUP BY/ORDER BY use aliases) */
  aliasExpr: Map<string, AstNode>;
  /** aggregate signature → output field on grouped rows */
  aggFields: Map<string, string>;
}

const TEMP_PREFIX = "__sql_";

async function executeSingleSelect(
  stmt: AstNode,
  sources: Map<string, DataTable>,
): Promise<DataTable> {
  // ── FROM ──
  const sourceMap = resolveFrom(stmt, sources);
  const base: DataTable =
    !stmt.from && sourceMap.size === 0
      ? { fields: {}, rows: [{}] } // SELECT 1 AS x — one row of literals
      : executePipeline(sourceMap, { steps: [] });

  let fields: Record<string, DataFieldDescriptor> = { ...base.fields };
  let rows: NormalizedRecord[] = base.rows;

  const columns: AstNode[] = Array.isArray(stmt.columns) ? stmt.columns : [];
  const hasStar =
    stmt.columns === "*" ||
    columns.length === 0 ||
    columns.some((c) => c.expr?.type === "column_ref" && columnName(c.expr) === "*");

  const ctx: SelectContext = { aliasExpr: new Map(), aggFields: new Map() };
  for (const col of columns) {
    if (col.as && col.expr && col.expr.type !== "aggr_func") {
      ctx.aliasExpr.set(String(col.as), col.expr);
    }
  }

  // ── WHERE ── (aggregates aren't valid here)
  if (stmt.where) {
    const where = stmt.where;
    rows = rows.filter((row) => isTruthy(evalExpr(where, row, ctx, false)));
  }

  // ── Analyze SELECT ──
  const grouped =
    (stmt.groupby?.columns?.length ?? 0) > 0 ||
    columns.some((c) => containsAggregate(c.expr)) ||
    (stmt.having != null);

  const aggs: AggSpec[] = [];
  const preCompute: { field: string; node: AstNode }[] = [];
  const postCompute: { field: string; node: AstNode }[] = [];
  const projection: { output: string; source: string }[] = [];
  const literalFields: Record<string, DataFieldDescriptor> = {};

  /** Register an aggregate (deduped by signature) and return its field. */
  const registerAgg = (node: AstNode, alias: string | null, hidden: boolean): string => {
    const sig = aggSignature(node);
    const existing = ctx.aggFields.get(sig);
    if (existing) {
      if (!hidden) {
        const spec = aggs.find((a) => a.def.outputField === existing);
        if (spec && spec.hidden) spec.hidden = false;
      }
      return existing;
    }
    const def = parseAggregation(node, alias, aggs.length, preCompute);
    // Avoid two different aggregates colliding on the same default name
    if (aggs.some((a) => a.def.outputField === def.outputField)) {
      def.outputField = `${def.outputField}_${aggs.length + 1}`;
      def.outputLabel = alias ?? def.outputField;
    }
    aggs.push({ def, hidden });
    ctx.aggFields.set(sig, def.outputField);
    return def.outputField;
  };

  /** Register every aggregate nested inside an expression. */
  const registerNestedAggs = (node: AstNode, hidden: boolean) => {
    walk(node, (n) => {
      if (n?.type === "aggr_func") {
        registerAgg(n, null, hidden);
        return false; // don't descend into aggregate args
      }
      return true;
    });
  };

  // ── GROUP BY keys ──
  const groupFields: string[] = [];
  for (const [i, g] of (stmt.groupby?.columns ?? []).entries()) {
    if (g?.type === "column_ref") {
      const name = columnName(g);
      const aliased = ctx.aliasExpr.get(name);
      if (aliased && !(aliased.type === "column_ref" && columnName(aliased) === name)) {
        // GROUP BY <select alias> — compute the aliased expression up front
        if (aliased.type === "column_ref") {
          groupFields.push(columnName(aliased));
        } else {
          preCompute.push({ field: name, node: aliased });
          groupFields.push(name);
        }
      } else {
        groupFields.push(name);
      }
    } else if (g?.type === "number" && Number.isInteger(g.value)) {
      // GROUP BY 1 — positional reference into the select list
      const col = columns[g.value - 1];
      if (!col) throw new Error(`GROUP BY position ${g.value} is out of range`);
      const out = col.as ? String(col.as) : col.expr?.type === "column_ref" ? columnName(col.expr) : `expr_${g.value}`;
      if (col.expr?.type === "column_ref") groupFields.push(columnName(col.expr));
      else {
        preCompute.push({ field: out, node: col.expr });
        groupFields.push(out);
      }
    } else if (g) {
      // GROUP BY <expression>: reuse a matching select expression's column
      const sig = nodeSignature(g);
      const match = columns.find((c) => c.expr && nodeSignature(c.expr) === sig);
      const field = match?.as ? String(match.as) : `${TEMP_PREFIX}group_${i}`;
      preCompute.push({ field, node: g });
      groupFields.push(field);
    }
  }

  // ── SELECT columns ──
  for (const [i, col] of columns.entries()) {
    const expr = col.expr;
    const alias: string | null = col.as ? String(col.as) : null;
    if (!expr) continue;

    if (expr.type === "column_ref") {
      const name = columnName(expr);
      if (name === "*") continue;
      if (grouped && !groupFields.includes(name)) {
        // Non-grouped column in a grouped query: MySQL returns an arbitrary
        // value from the group; carry the first one instead of dropping it.
        const out = alias ?? name;
        aggs.push({
          def: { sourceField: name, operation: "first", outputField: out, outputLabel: out },
          hidden: false,
        });
        projection.push({ output: out, source: out });
      } else {
        projection.push({ output: alias ?? name, source: name });
      }
      continue;
    }

    if (expr.type === "aggr_func") {
      const field = registerAgg(expr, alias, false);
      projection.push({ output: alias ?? field, source: field });
      continue;
    }

    if (isLiteralNode(expr)) {
      const value = literalValue(expr);
      const out = alias ?? (value === null ? "null" : String(value));
      literalFields[out] = {
        type: typeof value === "number" ? "number" : typeof value === "boolean" ? "boolean" : "string",
        label: out,
      };
      postCompute.push({ field: out, node: expr });
      projection.push({ output: out, source: out });
      continue;
    }

    // Computed expression
    const out = alias ?? `expr_${i + 1}`;
    if (containsAggregate(expr)) {
      registerNestedAggs(expr, true);
      postCompute.push({ field: out, node: expr });
    } else if (grouped && !groupFields.includes(out)) {
      // Row-level expression in a grouped query: compute per row, then carry
      // the group's first value (MySQL "any value" semantics).
      const tmp = `${TEMP_PREFIX}pre_${i}`;
      preCompute.push({ field: tmp, node: expr });
      aggs.push({
        def: { sourceField: tmp, operation: "first", outputField: out, outputLabel: out },
        hidden: false,
      });
    } else if (!groupFields.includes(out)) {
      preCompute.push({ field: out, node: expr });
    }
    projection.push({ output: out, source: out });
  }

  // Aggregates referenced only from HAVING / ORDER BY still need computing
  if (stmt.having) registerNestedAggs(stmt.having, true);
  for (const o of stmt.orderby ?? []) {
    if (grouped || containsAggregate(o.expr)) registerNestedAggs(o.expr, true);
  }

  // ── Pre-group computed columns ──
  if (preCompute.length > 0) {
    rows = rows.map((row) => {
      const next: NormalizedRecord = { ...row };
      for (const { field, node } of preCompute) {
        next[field] = toScalar(evalExpr(node, next, ctx, false));
      }
      return next;
    });
    for (const { field } of preCompute) {
      if (!fields[field]) fields[field] = inferDescriptor(field, rows.map((r) => r[field] ?? null));
    }
  }

  // ── GROUP BY / aggregates ──
  if (grouped) {
    const step: GroupByStep = {
      type: "group_by",
      groupFields,
      aggregations: aggs.map((a) => a.def),
    };
    const result = executePipeline(new Map([["t", { fields, rows }]]), { steps: [step] });
    fields = result.fields;
    rows = result.rows;
  }

  // ── Post-group expressions (literals, expressions over aggregates) ──
  if (postCompute.length > 0) {
    rows = rows.map((row) => {
      const next: NormalizedRecord = { ...row };
      for (const { field, node } of postCompute) {
        next[field] = toScalar(evalExpr(node, next, ctx, true));
      }
      return next;
    });
    for (const { field } of postCompute) {
      fields[field] = literalFields[field] ?? inferDescriptor(field, rows.map((r) => r[field] ?? null));
    }
  }

  // ── HAVING ──
  if (stmt.having) {
    const having = stmt.having;
    rows = rows.filter((row) => isTruthy(evalExpr(having, row, ctx, true)));
  }

  // ── ORDER BY ──
  if (Array.isArray(stmt.orderby) && stmt.orderby.length > 0) {
    const sorts: { field: string; direction: "asc" | "desc" }[] = [];
    const sortTemps: { field: string; node: AstNode }[] = [];
    for (const [i, o] of stmt.orderby.entries()) {
      const direction = String(o.type ?? "ASC").toUpperCase() === "DESC" ? "desc" : "asc";
      const e = o.expr;
      let field: string | null = null;
      if (e?.type === "number" && Number.isInteger(e.value)) {
        // ORDER BY 2 — positional reference into the select list
        const p = projection[e.value - 1];
        if (!p) throw new Error(`ORDER BY position ${e.value} is out of range`);
        field = p.source;
      } else if (e?.type === "column_ref") {
        const name = columnName(e);
        const proj = projection.find((p) => p.output === name);
        if (rows.length === 0 || rows.some((r) => name in r)) field = name;
        else if (proj) field = proj.source;
        else field = name;
      } else if (e?.type === "aggr_func" && ctx.aggFields.has(aggSignature(e))) {
        field = ctx.aggFields.get(aggSignature(e))!;
      }
      if (!field) {
        field = `${TEMP_PREFIX}order_${i}`;
        sortTemps.push({ field, node: e });
      }
      sorts.push({ field, direction });
    }
    if (sortTemps.length > 0) {
      rows = rows.map((row) => {
        const next: NormalizedRecord = { ...row };
        for (const { field, node } of sortTemps) {
          next[field] = toScalar(evalExpr(node, next, ctx, grouped));
        }
        return next;
      });
    }
    rows = [...rows].sort((a, b) => compareRowsBy(a, b, sorts));
  }

  // ── Projection ──
  let outFields: Record<string, DataFieldDescriptor>;
  if (hasStar) {
    outFields = {};
    for (const [k, d] of Object.entries(fields)) {
      if (!k.startsWith(TEMP_PREFIX)) outFields[k] = d;
    }
    for (const p of projection) {
      const d = fields[p.source] ?? literalFields[p.output];
      if (d) outFields[p.output] = { ...d, label: p.output };
    }
    const extra = projection.filter((p) => p.output !== p.source);
    rows = rows.map((row) => {
      const next: NormalizedRecord = {};
      for (const [k, v] of Object.entries(row)) {
        if (!k.startsWith(TEMP_PREFIX)) next[k] = v;
      }
      for (const p of extra) next[p.output] = row[p.source] ?? null;
      return next;
    });
  } else {
    outFields = {};
    for (const p of projection) {
      const d = fields[p.source] ?? literalFields[p.output];
      if (d) outFields[p.output] = { ...d, label: p.output };
    }
    rows = rows.map((row) => {
      const next: NormalizedRecord = {};
      for (const p of projection) next[p.output] = row[p.source] ?? null;
      return next;
    });
  }

  // ── DISTINCT ──
  if (String(stmt.distinct ?? "").toUpperCase() === "DISTINCT") {
    rows = distinctRows(rows);
  }

  // ── LIMIT / OFFSET ──
  const limit = parseLimit(stmt.limit);
  if (limit) {
    rows = rows.slice(limit.offset, limit.count == null ? undefined : limit.offset + limit.count);
  }

  return { fields: outFields, rows };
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
    if (fromItem.join) {
      throw new Error("JOIN isn't supported in SQL mode yet — use the pipeline's merge step instead");
    }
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

function parseLimit(limit: AstNode): { count: number | null; offset: number } | null {
  const vals = limit?.value;
  if (!Array.isArray(vals) || vals.length === 0) return null;
  const num = (n: AstNode) => {
    const v = Number(n?.value);
    return Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
  };
  if (vals.length === 1) return { count: num(vals[0]), offset: 0 };
  // `LIMIT n OFFSET m` → [n, m];  `LIMIT m, n` → [m, n]
  const sep = String(limit.seperator ?? limit.separator ?? "").toLowerCase();
  if (sep === "offset") return { count: num(vals[0]), offset: num(vals[1]) ?? 0 };
  return { count: num(vals[1]), offset: num(vals[0]) ?? 0 };
}

// ─── Aggregates ────────────────────────────────────────

const AGG_OPS: Record<string, AggregationDef["operation"]> = {
  COUNT: "count",
  SUM: "sum",
  AVG: "avg",
  MIN: "min",
  MAX: "max",
  FIRST: "first",
  LAST: "last",
  MEDIAN: "median",
  ANY_VALUE: "first",
  P50: "p50",
  P95: "p95",
  P99: "p99",
};

/** Aggregates the MySQL grammar doesn't know, so it parses them as plain
 *  `function` nodes. The visual query builder emits these (COUNT_DISTINCT,
 *  MEDIAN, P50/P95/P99), so they must work in SQL mode too. */
const EXTRA_AGGREGATES = new Set(["COUNT_DISTINCT", "MEDIAN", "P50", "P95", "P99", "FIRST", "LAST", "ANY_VALUE"]);

function functionNodeName(node: AstNode): string {
  const n = node?.name;
  if (typeof n === "string") return n.toUpperCase();
  const parts = n?.name;
  if (Array.isArray(parts) && parts.length === 1) return String(parts[0]?.value ?? "").toUpperCase();
  return "";
}

/** Rewrite single-argument `function` nodes named in EXTRA_AGGREGATES into
 *  the `aggr_func` shape the rest of the engine understands (in place). */
function normalizeExtraAggregates(node: AstNode, seen = new Set<object>()): void {
  if (!node || typeof node !== "object" || seen.has(node)) return;
  seen.add(node);
  if (node.type === "function") {
    const name = functionNodeName(node);
    const args = node.args?.value;
    if (EXTRA_AGGREGATES.has(name) && Array.isArray(args) && args.length === 1) {
      const isCountDistinct = name === "COUNT_DISTINCT";
      const arg = args[0];
      for (const k of Object.keys(node)) delete node[k];
      Object.assign(node, {
        type: "aggr_func",
        name: isCountDistinct ? "COUNT" : name,
        args: isCountDistinct ? { expr: arg, distinct: "DISTINCT" } : { expr: arg },
        over: null,
      });
      normalizeExtraAggregates(arg, seen);
      return;
    }
  }
  for (const v of Object.values(node)) {
    if (Array.isArray(v)) v.forEach((x) => normalizeExtraAggregates(x, seen));
    else if (v && typeof v === "object") normalizeExtraAggregates(v, seen);
  }
}

/**
 * Convert an aggr_func node to an AggregationDef. Expression arguments
 * (`SUM(amount * -1)`) are pre-computed into a temp column.
 */
function parseAggregation(
  expr: AstNode,
  alias: string | null,
  index: number,
  preCompute: { field: string; node: AstNode }[],
): AggregationDef {
  const funcName = String(expr.name ?? "").toUpperCase();
  let operation = AGG_OPS[funcName];
  if (!operation) throw new Error(`Unsupported aggregate function: ${funcName}`);

  const distinct = String(expr.args?.distinct ?? "").toUpperCase() === "DISTINCT";
  if (distinct) {
    if (operation !== "count") throw new Error(`${funcName}(DISTINCT …) isn't supported`);
    operation = "count_distinct";
  }

  const argExpr = expr.args?.expr;
  let sourceField: string;
  let argName: string;
  if (!argExpr || argExpr.type === "star" || (argExpr.type === "column_ref" && columnName(argExpr) === "*")) {
    sourceField = "*";
    argName = "*";
  } else if (argExpr.type === "column_ref") {
    sourceField = columnName(argExpr);
    argName = sourceField;
  } else {
    sourceField = `${TEMP_PREFIX}agg_${index}`;
    argName = `expr${index + 1}`;
    preCompute.push({ field: sourceField, node: argExpr });
  }

  // Default names match the previous engine ("count_*", "sum_amount") so
  // saved widget bindings keep working.
  const outputField = alias ?? `${funcName.toLowerCase()}_${argName}`;
  return { sourceField, operation, outputField, outputLabel: alias ?? outputField };
}

function containsAggregate(node: AstNode): boolean {
  let found = false;
  walk(node, (n) => {
    if (n?.type === "aggr_func") found = true;
    return !found;
  });
  return found;
}

/** Depth-first walk over AST child nodes; `visit` returns false to stop
 *  descending into that node. */
function walk(node: AstNode, visit: (n: AstNode) => boolean): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const n of node) walk(n, visit);
    return;
  }
  if (!visit(node)) return;
  for (const key of ["left", "right", "expr", "args", "value", "cond", "result"]) {
    const child = node[key];
    if (child && typeof child === "object") walk(child, visit);
  }
}

function nodeSignature(node: AstNode): string {
  return JSON.stringify(node, (k, v) => (k === "loc" || k === "parentheses" ? undefined : v));
}

function aggSignature(node: AstNode): string {
  return `agg:${nodeSignature({ name: String(node.name ?? "").toUpperCase(), args: node.args })}`;
}

// ─── Expression evaluation ─────────────────────────────

function columnName(node: AstNode): string {
  const c = node?.column;
  if (typeof c === "string") return c;
  if (c && typeof c === "object") return String(c.expr?.value ?? c.value ?? "");
  return String(node?.value ?? "");
}

function isLiteralNode(node: AstNode): boolean {
  return (
    node?.type === "number" ||
    node?.type === "bool" ||
    node?.type === "null" ||
    node?.type === "single_quote_string" ||
    node?.type === "double_quote_string" ||
    node?.type === "string" ||
    node?.type === "natural_string"
  );
}

function literalValue(node: AstNode): Scalar {
  switch (node?.type) {
    case "number":
      return Number(node.value);
    case "bool":
      return Boolean(node.value);
    case "null":
      return null;
    default: {
      // String literals may hold date macros: WHERE date >= '{{now-7d}}'
      const v = node?.value;
      return typeof v === "string" ? resolveDateMacro(v) : (v ?? null);
    }
  }
}

function isTruthy(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  if (typeof v === "number") return v !== 0 && !Number.isNaN(v);
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (s === "" || s === "false" || s === "0") return false;
    return true;
  }
  return Boolean(v);
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function toScalar(v: unknown): Scalar {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" || typeof v === "boolean") return v;
  if (Array.isArray(v)) return v.join(", ");
  return String(v);
}

function likeToRegex(pattern: string): RegExp {
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]!;
    if (ch === "\\" && i + 1 < pattern.length) {
      re += pattern[i + 1]!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      i++;
    } else if (ch === "%") re += "[\\s\\S]*";
    else if (ch === "_") re += "[\\s\\S]";
    else re += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  // MySQL's default collation is case-insensitive
  return new RegExp(`^${re}$`, "i");
}

const likeCache = new Map<string, RegExp>();
function matchLike(value: unknown, pattern: unknown): boolean | null {
  if (value === null || value === undefined || pattern === null || pattern === undefined) return null;
  const p = String(pattern);
  let re = likeCache.get(p);
  if (!re) {
    re = likeToRegex(p);
    if (likeCache.size > 200) likeCache.clear();
    likeCache.set(p, re);
  }
  return re.test(String(value));
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function localDay(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function evalExpr(node: AstNode, row: NormalizedRecord, ctx: SelectContext, aggregated: boolean, depth = 0): unknown {
  if (depth > 64) throw new Error("SQL expression is nested too deeply");
  if (node === null || node === undefined) return null;
  const ev = (n: AstNode) => evalExpr(n, row, ctx, aggregated, depth + 1);

  switch (node.type) {
    case "column_ref": {
      const name = columnName(node);
      if (name in row) return row[name] ?? null;
      // Fall back to a SELECT alias (MySQL allows aliases in GROUP BY /
      // HAVING / ORDER BY; we're lenient and allow them in WHERE too)
      const aliased = ctx.aliasExpr.get(name);
      if (aliased && !(aliased.type === "column_ref" && columnName(aliased) === name)) {
        return ev(aliased);
      }
      return null;
    }
    case "number":
    case "bool":
    case "null":
    case "single_quote_string":
    case "double_quote_string":
    case "string":
    case "natural_string":
      return literalValue(node);
    case "expr_list":
      return Array.isArray(node.value) ? node.value.map(ev) : [];
    case "aggr_func": {
      if (!aggregated) throw new Error(`Aggregate ${node.name}() can't be used here`);
      const field = ctx.aggFields.get(aggSignature(node));
      return field ? row[field] ?? null : null;
    }
    case "unary_expr": {
      const op = String(node.operator).toUpperCase();
      const v = ev(node.expr);
      if (op === "NOT" || op === "!") return v === null || v === undefined ? null : !isTruthy(v);
      if (op === "-") {
        const n = toNum(v);
        return n === null ? null : -n;
      }
      if (op === "+") return toNum(v);
      throw new Error(`Unsupported operator: ${node.operator}`);
    }
    case "binary_expr":
      return evalBinary(node, ev);
    case "function":
      return callFunction(node, ev);
    case "case": {
      const subject = node.expr ? ev(node.expr) : undefined;
      for (const arm of node.args ?? []) {
        if (arm.type === "when") {
          const cond = ev(arm.cond);
          const hit = node.expr ? valuesEqual(subject as Scalar, cond as Scalar) : isTruthy(cond);
          if (hit) return ev(arm.result);
        } else if (arm.type === "else") {
          return ev(arm.result);
        }
      }
      return null;
    }
    case "cast": {
      const v = ev(node.expr);
      const target = String(node.target?.[0]?.dataType ?? "").toUpperCase();
      if (["SIGNED", "UNSIGNED", "INT", "INTEGER"].includes(target)) {
        const n = toNum(v);
        return n === null ? null : Math.trunc(n);
      }
      if (["DECIMAL", "FLOAT", "DOUBLE", "REAL", "NUMERIC"].includes(target)) return toNum(v);
      if (target === "DATE") {
        const d = toLocalDate(v as Scalar);
        return isNaN(d.getTime()) ? null : localDay(d);
      }
      return v === null || v === undefined ? null : String(v);
    }
    default:
      throw new Error(`Unsupported SQL expression: ${node.type}`);
  }
}

function evalBinary(node: AstNode, ev: (n: AstNode) => unknown): unknown {
  const op = String(node.operator).toUpperCase();

  // Logical operators short-circuit (SQL three-valued logic)
  if (op === "AND" || op === "&&") {
    const l = ev(node.left);
    if (l !== null && l !== undefined && !isTruthy(l)) return false;
    const r = ev(node.right);
    if (r !== null && r !== undefined && !isTruthy(r)) return false;
    return l === null || l === undefined || r === null || r === undefined ? null : true;
  }
  if (op === "OR" || op === "||") {
    const l = ev(node.left);
    if (isTruthy(l)) return true;
    const r = ev(node.right);
    if (isTruthy(r)) return true;
    return l === null || l === undefined || r === null || r === undefined ? null : false;
  }
  if (op === "XOR") {
    const l = ev(node.left);
    const r = ev(node.right);
    if (l === null || l === undefined || r === null || r === undefined) return null;
    return isTruthy(l) !== isTruthy(r);
  }

  if (op === "IS" || op === "IS NOT") {
    const l = ev(node.left);
    const r = node.right?.type === "null" ? null : ev(node.right);
    let res: boolean;
    if (r === null || r === undefined) res = l === null || l === undefined;
    else if (typeof r === "boolean") res = l !== null && l !== undefined && isTruthy(l) === r;
    else res = valuesEqual(l as Scalar, r as Scalar);
    return op === "IS" ? res : !res;
  }

  if (op === "IN" || op === "NOT IN") {
    const l = ev(node.left) as Scalar;
    if (l === null || l === undefined) return null;
    const list = ev(node.right);
    const items = (Array.isArray(list) ? list : [list]) as Scalar[];
    const hit = items.some((v) => valuesEqual(l, v));
    return op === "IN" ? hit : !hit;
  }

  if (op === "BETWEEN" || op === "NOT BETWEEN") {
    const l = ev(node.left) as Scalar;
    const bounds = ev(node.right);
    const [lo, hi] = (Array.isArray(bounds) ? bounds : []) as Scalar[];
    const a = compareValues(l, lo);
    const b = compareValues(l, hi);
    if (a === null || b === null) return null;
    const inside = a >= 0 && b <= 0;
    return op === "BETWEEN" ? inside : !inside;
  }

  if (op === "LIKE" || op === "NOT LIKE") {
    const res = matchLike(ev(node.left), ev(node.right));
    if (res === null) return null;
    return op === "LIKE" ? res : !res;
  }

  if (op === "REGEXP" || op === "RLIKE" || op === "NOT REGEXP") {
    const l = ev(node.left);
    const r = ev(node.right);
    if (l === null || l === undefined || r === null || r === undefined) return null;
    let re: RegExp;
    try {
      re = new RegExp(String(r), "i");
    } catch {
      throw new Error(`Invalid REGEXP pattern: ${String(r)}`);
    }
    const res = re.test(String(l));
    return op === "NOT REGEXP" ? !res : res;
  }

  const l = ev(node.left) as Scalar;
  const r = ev(node.right) as Scalar;

  switch (op) {
    case "=":
    case "<=>":
      if (op === "=" && (l === null || l === undefined || r === null || r === undefined)) return null;
      return valuesEqual(l, r);
    case "!=":
    case "<>":
      if (l === null || l === undefined || r === null || r === undefined) return null;
      return !valuesEqual(l, r);
    case ">":
    case ">=":
    case "<":
    case "<=": {
      const c = compareValues(l, r);
      if (c === null) return null;
      return op === ">" ? c > 0 : op === ">=" ? c >= 0 : op === "<" ? c < 0 : c <= 0;
    }
  }

  // Arithmetic — NULL in, NULL out
  const a = toNum(l);
  const b = toNum(r);
  if (a === null || b === null) return null;
  switch (op) {
    case "+":
      return a + b;
    case "-":
      return a - b;
    case "*":
      return a * b;
    case "/":
      return b === 0 ? null : a / b;
    case "DIV":
      return b === 0 ? null : Math.trunc(a / b);
    case "%":
    case "MOD":
      return b === 0 ? null : a % b;
    default:
      throw new Error(`Unsupported operator: ${node.operator}`);
  }
}

function functionName(node: AstNode): string {
  const n = node.name;
  if (typeof n === "string") return n.toUpperCase();
  const parts = n?.name;
  if (Array.isArray(parts) && parts.length > 0) {
    return String(parts[parts.length - 1]?.value ?? "").toUpperCase();
  }
  return "";
}

function callFunction(node: AstNode, ev: (n: AstNode) => unknown): unknown {
  const name = functionName(node);
  const argNodes: AstNode[] = Array.isArray(node.args?.value) ? node.args.value : [];
  const args = () => argNodes.map(ev);
  const num = (i: number) => toNum(ev(argNodes[i]));
  const str = (i: number) => {
    const v = ev(argNodes[i]);
    return v === null || v === undefined ? null : String(v);
  };
  const date = (i: number) => {
    const d = toLocalDate(ev(argNodes[i]) as Scalar);
    return isNaN(d.getTime()) ? null : d;
  };

  switch (name) {
    // Numeric
    case "ROUND": {
      const x = num(0);
      if (x === null) return null;
      const places = argNodes.length > 1 ? num(1) ?? 0 : 0;
      const f = 10 ** places;
      return Math.round(x * f) / f;
    }
    case "ABS": { const x = num(0); return x === null ? null : Math.abs(x); }
    case "FLOOR": { const x = num(0); return x === null ? null : Math.floor(x); }
    case "CEIL":
    case "CEILING": { const x = num(0); return x === null ? null : Math.ceil(x); }
    case "SQRT": { const x = num(0); return x === null || x < 0 ? null : Math.sqrt(x); }
    case "POW":
    case "POWER": {
      const x = num(0); const y = num(1);
      return x === null || y === null ? null : x ** y;
    }
    case "MOD": {
      const x = num(0); const y = num(1);
      return x === null || y === null || y === 0 ? null : x % y;
    }
    case "GREATEST":
    case "LEAST": {
      const vals = args() as Scalar[];
      if (vals.some((v) => v === null || v === undefined)) return null;
      return vals.reduce((m, v) => {
        const c = compareValues(v, m) ?? 0;
        return name === "GREATEST" ? (c > 0 ? v : m) : (c < 0 ? v : m);
      });
    }

    // Null handling / conditionals
    case "COALESCE":
    case "IFNULL": {
      for (const n of argNodes) {
        const v = ev(n);
        if (v !== null && v !== undefined) return v;
      }
      return null;
    }
    case "NULLIF": {
      const a = ev(argNodes[0]) as Scalar;
      return valuesEqual(a, ev(argNodes[1]) as Scalar) ? null : a;
    }
    case "IF":
      return isTruthy(ev(argNodes[0])) ? ev(argNodes[1]) : ev(argNodes[2]);

    // Strings
    case "UPPER":
    case "UCASE": { const s = str(0); return s === null ? null : s.toUpperCase(); }
    case "LOWER":
    case "LCASE": { const s = str(0); return s === null ? null : s.toLowerCase(); }
    case "LENGTH":
    case "CHAR_LENGTH": { const s = str(0); return s === null ? null : s.length; }
    case "TRIM": { const s = str(0); return s === null ? null : s.trim(); }
    case "LTRIM": { const s = str(0); return s === null ? null : s.trimStart(); }
    case "RTRIM": { const s = str(0); return s === null ? null : s.trimEnd(); }
    case "CONCAT": {
      const vals = args();
      return vals.some((v) => v === null || v === undefined) ? null : vals.map(String).join("");
    }
    case "CONCAT_WS": {
      const [sep, ...rest] = args();
      if (sep === null || sep === undefined) return null;
      return rest.filter((v) => v !== null && v !== undefined).map(String).join(String(sep));
    }
    case "SUBSTR":
    case "SUBSTRING": {
      const s = str(0);
      const pos = num(1);
      if (s === null || pos === null) return null;
      const start = pos > 0 ? pos - 1 : Math.max(0, s.length + pos);
      const len = argNodes.length > 2 ? num(2) : null;
      return len === null ? s.slice(start) : s.slice(start, start + Math.max(0, len));
    }
    case "LEFT": { const s = str(0); const n = num(1); return s === null || n === null ? null : s.slice(0, Math.max(0, n)); }
    case "RIGHT": { const s = str(0); const n = num(1); return s === null || n === null ? null : n <= 0 ? "" : s.slice(-n); }
    case "REPLACE": {
      const s = str(0); const from = str(1); const to = str(2);
      return s === null || from === null || to === null ? null : from === "" ? s : s.split(from).join(to);
    }

    // Dates (local time, matching the date macros)
    case "NOW":
    case "CURRENT_TIMESTAMP":
      return new Date().toISOString();
    case "CURDATE":
    case "CURRENT_DATE":
      return localDay(new Date());
    case "DATE": { const d = date(0); return d ? localDay(d) : null; }
    case "YEAR": { const d = date(0); return d ? d.getFullYear() : null; }
    case "MONTH": { const d = date(0); return d ? d.getMonth() + 1 : null; }
    case "DAY":
    case "DAYOFMONTH": { const d = date(0); return d ? d.getDate() : null; }
    case "HOUR": { const d = date(0); return d ? d.getHours() : null; }
    case "DAYOFWEEK": { const d = date(0); return d ? d.getDay() + 1 : null; }
    case "WEEKDAY": { const d = date(0); return d ? (d.getDay() + 6) % 7 : null; }
    case "DATEDIFF": {
      const a = date(0); const b = date(1);
      if (!a || !b) return null;
      const da = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
      const db = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
      return Math.round((da - db) / 86_400_000);
    }
    case "DATE_ADD":
    case "DATE_SUB":
    case "ADDDATE":
    case "SUBDATE": {
      const d = date(0);
      const interval = argNodes[1];
      if (!d) return null;
      let amount: number | null;
      let unit = "DAY";
      if (interval?.type === "interval") {
        amount = toNum(ev(interval.expr));
        unit = String(interval.unit ?? "day").toUpperCase();
      } else {
        amount = num(1);
      }
      if (amount === null) return null;
      if (name === "DATE_SUB" || name === "SUBDATE") amount = -amount;
      const out = new Date(d);
      switch (unit) {
        case "SECOND": out.setSeconds(out.getSeconds() + amount); break;
        case "MINUTE": out.setMinutes(out.getMinutes() + amount); break;
        case "HOUR": out.setHours(out.getHours() + amount); break;
        case "DAY": out.setDate(out.getDate() + amount); break;
        case "WEEK": out.setDate(out.getDate() + amount * 7); break;
        case "MONTH": out.setMonth(out.getMonth() + amount); break;
        case "YEAR": out.setFullYear(out.getFullYear() + amount); break;
        default: throw new Error(`Unsupported INTERVAL unit: ${unit}`);
      }
      // Keep date-only inputs date-only
      const raw = ev(argNodes[0]);
      return typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw) && ["DAY", "WEEK", "MONTH", "YEAR"].includes(unit)
        ? localDay(out)
        : out.toISOString();
    }
    default:
      throw new Error(`Unsupported SQL function: ${name || "(unknown)"}`);
  }
}

// ─── Helpers ───────────────────────────────────────────

function inferDescriptor(field: string, values: Scalar[]): DataFieldDescriptor {
  const sample = values.find((v) => v !== null && v !== undefined && v !== "");
  const type: DataFieldDescriptor["type"] =
    typeof sample === "number"
      ? "number"
      : typeof sample === "boolean"
        ? "boolean"
        : typeof sample === "string" && /^\d{4}-\d{2}-\d{2}/.test(sample)
          ? "datetime"
          : "string";
  return { type, label: field };
}

function distinctRows(rows: NormalizedRecord[]): NormalizedRecord[] {
  const seen = new Set<string>();
  const out: NormalizedRecord[] = [];
  for (const row of rows) {
    const key = Object.keys(row)
      .sort()
      .map((k) => `${k}=${keyOf(row[k])}`)
      .join("\u0001");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}
