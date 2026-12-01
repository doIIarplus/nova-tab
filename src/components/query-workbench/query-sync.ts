/**
 * Bidirectional sync between Visual Query and SQL.
 *
 * - visualQueryToSql: deterministic SQL generation from a VisualQuery
 * - validateSql: validation using node-sql-parser (CSP-safe, no eval)
 * - sqlToVisualQuery: strict regex parse of the simple SELECT subset the
 *   visual builder can represent (returns null rather than dropping clauses)
 * - pipelineToVisualQuery: rebuild a VisualQuery from a saved pipeline
 */

import type { FilterCondition, AggregationDef, TransformPipeline } from "@/core/types/transform.js";
import type { SelectedSource } from "./DatasetSelector.js";
import type { VisualQuery } from "./VisualQueryBuilder.js";
import type { TimeRange } from "./TimeRangePicker.js";

// ─── Visual → SQL ──────────────────────────────────────

export function visualQueryToSql(
  query: VisualQuery,
  sources: SelectedSource[],
): string {
  const parts: string[] = [];
  const hasAggs = query.aggregations.length > 0;
  const hasGroupBy = query.groupBy.length > 0;

  // SELECT
  if (hasAggs || hasGroupBy) {
    const cols: string[] = [
      ...query.groupBy.map(ident),
      ...query.aggregations.map(aggToSql),
    ];
    parts.push(`SELECT ${cols.length > 0 ? cols.join(", ") : "*"}`);
  } else if (query.selectFields.length > 0) {
    parts.push(`SELECT ${query.selectFields.map(ident).join(", ")}`);
  } else {
    parts.push("SELECT *");
  }

  // FROM
  if (sources.length > 0) {
    parts.push(`FROM ${sources.map((s) => ident(s.alias)).join(", ")}`);
  }

  // WHERE
  if (query.where.conditions.length > 0) {
    const clauses = query.where.conditions.map(conditionToSql);
    parts.push(`WHERE ${clauses.join(` ${query.where.logic.toUpperCase()} `)}`);
  }

  // GROUP BY
  if (hasGroupBy) {
    parts.push(`GROUP BY ${query.groupBy.map(ident).join(", ")}`);
  }

  // HAVING
  if (query.having.conditions.length > 0) {
    const clauses = query.having.conditions.map(conditionToSql);
    parts.push(`HAVING ${clauses.join(` ${query.having.logic.toUpperCase()} `)}`);
  }

  // ORDER BY
  if (query.orderBy.length > 0) {
    parts.push(
      `ORDER BY ${query.orderBy.map((o) => `${ident(o.field)} ${o.direction.toUpperCase()}`).join(", ")}`,
    );
  }

  // LIMIT
  if (query.limit !== 1000) {
    parts.push(`LIMIT ${query.limit}`);
  }

  return parts.join("\n");
}

function ident(name: string): string {
  return /^[a-zA-Z_]\w*$/.test(name) ? name : `\`${name}\``;
}

function aggToSql(agg: AggregationDef): string {
  const op = agg.operation.toUpperCase();
  return `${op}(${ident(agg.sourceField)}) AS ${ident(agg.outputField)}`;
}

function conditionToSql(c: FilterCondition): string {
  const f = ident(c.field);
  const v = () => sqlLiteral(c.value);
  switch (c.operator) {
    case "eq":            return `${f} = ${v()}`;
    case "neq":           return `${f} != ${v()}`;
    case "gt":            return `${f} > ${v()}`;
    case "gte":           return `${f} >= ${v()}`;
    case "lt":            return `${f} < ${v()}`;
    case "lte":           return `${f} <= ${v()}`;
    case "contains":      return `${f} LIKE '%${escLike(c.value)}%'`;
    case "not_contains":  return `${f} NOT LIKE '%${escLike(c.value)}%'`;
    case "starts_with":   return `${f} LIKE '${escLike(c.value)}%'`;
    case "ends_with":     return `${f} LIKE '%${escLike(c.value)}'`;
    case "is_null":       return `${f} IS NULL`;
    case "is_not_null":   return `${f} IS NOT NULL`;
    case "in":            return `${f} IN (${(c.values ?? []).map(sqlLiteral).join(", ")})`;
    case "not_in":        return `${f} NOT IN (${(c.values ?? []).map(sqlLiteral).join(", ")})`;
    case "between":       return `${f} BETWEEN ${sqlLiteral(c.values?.[0])} AND ${sqlLiteral(c.values?.[1])}`;
    default:              return `${f} = ${v()}`;
  }
}

function sqlLiteral(v: unknown): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  return `'${String(v).replace(/'/g, "''")}'`;
}

function escLike(v: unknown): string {
  return String(v ?? "").replace(/'/g, "''");
}

// ─── SQL Validation (node-sql-parser, CSP-safe) ───────

export interface SqlValidation {
  valid: boolean;
  error?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let sqlParser: any = null;

async function getParser() {
  if (!sqlParser) {
    const { Parser } = await import("node-sql-parser/build/mysql");
    sqlParser = new Parser();
  }
  return sqlParser;
}

/**
 * Validate SQL syntax, table references, and column references.
 * Uses node-sql-parser (PEG.js-based, no eval — safe under Chrome extension CSP).
 */
export async function validateSql(
  sql: string,
  sourceAliases: string[],
  sourceColumns?: Record<string, string[]>,
): Promise<SqlValidation> {
  const trimmed = sql.trim();
  if (!trimmed) return { valid: false, error: "Empty query" };

  const parser = await getParser();

  try {
    parser.astify(trimmed);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const clean = msg
      .replace(/\n[\s\S]*$/, "")
      .slice(0, 120);
    return { valid: false, error: `Syntax error: ${clean}` };
  }

  try {
    // Check table references
    const tables: string[] = parser.tableList(trimmed);
    for (const entry of tables) {
      // Format: "select::db::table"
      const tableName = entry.split("::")[2];
      if (tableName && !sourceAliases.some((a) => a === tableName || a.replace(/[^a-zA-Z0-9_]/g, "_") === tableName)) {
        return { valid: false, error: `Unknown table: ${tableName}` };
      }
    }

    // Check column references
    if (sourceColumns) {
      const allKnownCols = new Set<string>();
      for (const cols of Object.values(sourceColumns)) {
        for (const c of cols) allKnownCols.add(c);
      }

      // SELECT aliases and literal values are not real columns
      const selectAliases = new Set<string>();
      const literalValues = new Set<string>();
      try {
        const rawAst = parser.astify(trimmed);
        // Walk all statements (handles UNION ALL chains)
        const stmts: unknown[] = [];
        const collectStmts = (node: Record<string, unknown>) => {
          stmts.push(node);
          if (node._next) collectStmts(node._next as Record<string, unknown>);
        };
        const firstStmt = Array.isArray(rawAst) ? rawAst[0] : rawAst;
        if (firstStmt) collectStmts(firstStmt as Record<string, unknown>);

        for (const stmt of stmts) {
          const s = stmt as Record<string, unknown>;
          if (s && "columns" in s && Array.isArray(s.columns)) {
            for (const col of s.columns) {
              if (col && typeof col === "object" && "as" in col && col.as) {
                selectAliases.add(col.as as string);
              }
              // Track literal values so they aren't flagged as unknown columns
              if (col && typeof col === "object" && "expr" in col) {
                const expr = col.expr as Record<string, unknown>;
                if (
                  expr.type === "single_quote_string" ||
                  expr.type === "double_quote_string" ||
                  expr.type === "string" ||
                  expr.type === "number" ||
                  expr.type === "bool" ||
                  expr.type === "null"
                ) {
                  literalValues.add(String(expr.value));
                }
              }
            }
          }
        }
      } catch { /* already validated syntax above */ }

      const columns: string[] = parser.columnList(trimmed);
      const tableNameSet = new Set(sourceAliases);
      for (const a of sourceAliases) tableNameSet.add(a.replace(/[^a-zA-Z0-9_]/g, "_"));

      const unknown: string[] = [];
      for (const entry of columns) {
        // Format: "select::table::column"
        const colName = entry.split("::")[2];
        if (!colName || colName === "(.*)") continue; // SELECT *
        if (tableNameSet.has(colName) || selectAliases.has(colName) || allKnownCols.has(colName) || literalValues.has(colName)) continue;
        if (!unknown.includes(colName)) unknown.push(colName);
      }

      if (unknown.length > 0) {
        return { valid: false, error: `Unknown column${unknown.length > 1 ? "s" : ""}: ${unknown.join(", ")}` };
      }
    }

    return { valid: true };
  } catch {
    return { valid: true }; // parse succeeded — if column extraction fails, still valid syntax
  }
}

// ─── SQL → Visual ──────────────────────────────────────

/** Thrown internally when part of the SQL has no visual equivalent. */
class Unrepresentable extends Error {}

const IDENT = String.raw`(?:\[[^\]]+\]|` + "`[^`]+`" + String.raw`|[A-Za-z_][\w.]*)`;
const IDENT_RE = new RegExp(`^${IDENT}$`);

/**
 * Attempt to parse a SQL string back into a VisualQuery.
 *
 * Returns null when any part of the SQL can't be shown in the visual builder
 * (joins, subqueries, DISTINCT, expressions, mixed AND/OR, unparseable
 * conditions…). Returning a partial query instead used to silently drop
 * those clauses from the visual view — and regenerate lossy SQL from it as
 * soon as the user touched the builder.
 */
export function sqlToVisualQuery(
  sql: string,
  allFieldKeys: string[],
): VisualQuery | null {
  const s = sql.trim().replace(/;\s*$/, "");
  if (!s) return null;

  // Normalize to single-line for regex matching, preserving string literals
  const norm = s.replace(/\n/g, " ").replace(/\s+/g, " ");

  // Must start with SELECT
  if (!/^SELECT\s/i.test(norm)) return null;
  // Constructs the builder has no control for.
  if (/^SELECT\s+DISTINCT\s/i.test(norm)) return null;
  if (/\b(JOIN|UNION|INTERSECT|EXCEPT|OFFSET|CASE|OVER)\b/i.test(stripStrings(norm))) return null;
  if (/\(\s*SELECT\b/i.test(norm)) return null;

  try {
    let rest = norm;

    // Extract LIMIT
    let limit = 1000;
    const limitMatch = rest.match(/\sLIMIT\s+(\d+)\s*$/i);
    if (limitMatch) {
      limit = parseInt(limitMatch[1]!, 10);
      rest = rest.slice(0, limitMatch.index!).trim();
    }
    if (/\sLIMIT\s/i.test(stripStrings(rest))) throw new Unrepresentable();

    // Extract ORDER BY
    const orderBy: { field: string; direction: "asc" | "desc" }[] = [];
    const orderMatch = rest.match(/\sORDER\s+BY\s+(.+)$/i);
    if (orderMatch) {
      rest = rest.slice(0, orderMatch.index!).trim();
      for (const part of splitTopLevel(orderMatch[1]!)) {
        const m = part.trim().match(new RegExp(`^(${IDENT})(?:\\s+(ASC|DESC))?$`, "i"));
        if (!m) throw new Unrepresentable();
        orderBy.push({
          field: stripIdent(m[1]!),
          direction: (m[2]?.toLowerCase() as "asc" | "desc" | undefined) ?? "asc",
        });
      }
    }

    // Extract HAVING
    let having: { conditions: FilterCondition[]; logic: "and" | "or" } = { conditions: [], logic: "and" };
    const havingMatch = rest.match(/\sHAVING\s+(.+)$/i);
    if (havingMatch) {
      rest = rest.slice(0, havingMatch.index!).trim();
      having = parseWhereClause(havingMatch[1]!);
    }

    // Extract GROUP BY
    const groupBy: string[] = [];
    const groupMatch = rest.match(/\sGROUP\s+BY\s+(.+)$/i);
    if (groupMatch) {
      rest = rest.slice(0, groupMatch.index!).trim();
      for (const p of splitTopLevel(groupMatch[1]!)) {
        const t = p.trim();
        if (!IDENT_RE.test(t)) throw new Unrepresentable();
        groupBy.push(stripIdent(t));
      }
    }

    // Extract WHERE
    let where: { conditions: FilterCondition[]; logic: "and" | "or" } = { conditions: [], logic: "and" };
    const whereMatch = rest.match(/\sWHERE\s+(.+)$/i);
    if (whereMatch) {
      rest = rest.slice(0, whereMatch.index!).trim();
      where = parseWhereClause(whereMatch[1]!);
    }

    // FROM — source selection lives in the dataset picker; just make sure it
    // is a plain list of table names (no subqueries / aliases with joins).
    const fromMatch = rest.match(/\sFROM\s+(.+)$/i);
    if (fromMatch) {
      for (const t of splitTopLevel(fromMatch[1]!)) {
        if (!new RegExp(`^${IDENT}(?:\\s+(?:AS\\s+)?[A-Za-z_]\\w*)?$`, "i").test(t.trim())) {
          throw new Unrepresentable();
        }
      }
      rest = rest.slice(0, fromMatch.index!).trim();
    }

    // Extract SELECT columns
    const selectPart = rest.replace(/^SELECT\s+/i, "").trim();
    const selectFields: string[] = [];
    const aggregations: AggregationDef[] = [];

    if (selectPart !== "*") {
      for (const col of splitTopLevel(selectPart)) {
        const trimCol = col.trim();
        // Aggregation: OP(field) AS alias
        const aggMatch = trimCol.match(
          new RegExp(`^(COUNT_DISTINCT|COUNT|SUM|AVG|MIN|MAX|MEDIAN|P50|P95|P99|FIRST|LAST)\\((${IDENT})\\)\\s+AS\\s+(${IDENT})$`, "i"),
        );
        if (aggMatch) {
          const op = aggMatch[1]!.toLowerCase() as AggregationDef["operation"];
          aggregations.push({
            sourceField: stripIdent(aggMatch[2]!),
            operation: op,
            outputField: stripIdent(aggMatch[3]!),
            outputLabel: stripIdent(aggMatch[3]!),
          });
        } else if (IDENT_RE.test(trimCol)) {
          selectFields.push(stripIdent(trimCol));
        } else {
          // Expression, function call, literal or "col AS alias"
          throw new Unrepresentable();
        }
      }
    }

    if (aggregations.length > 0 || groupBy.length > 0) {
      // In grouped queries the only plain columns allowed are the group keys.
      if (selectFields.some((f) => !groupBy.includes(f))) throw new Unrepresentable();
    } else if (allFieldKeys.length > 0 && selectFields.some((f) => !allFieldKeys.includes(f))) {
      throw new Unrepresentable();
    }

    return {
      selectFields: aggregations.length > 0 || groupBy.length > 0 ? [] : selectFields,
      where,
      groupBy,
      aggregations,
      having,
      orderBy,
      limit,
    };
  } catch {
    return null;
  }
}

/**
 * Rebuild a VisualQuery from a pipeline saved by the workbench, so editing a
 * visual saved query starts from what was saved instead of an empty builder
 * (whose "Update" would then overwrite the pipeline with nothing).
 *
 * A filter on a single field with `gte {{now-…}}` / `lte {{now}}` is read back
 * as the time-range preset that produced it. Returns null when the pipeline
 * uses steps the builder can't show.
 */
export function pipelineToVisualQuery(
  pipeline: TransformPipeline,
): { query: VisualQuery; timeRange: TimeRange | null } | null {
  const query: VisualQuery = {
    selectFields: [],
    where: { conditions: [], logic: "and" },
    groupBy: [],
    aggregations: [],
    having: { conditions: [], logic: "and" },
    orderBy: [],
    limit: 1000,
  };
  let timeRange: TimeRange | null = null;
  let filterCount = 0;

  for (const step of pipeline.steps) {
    switch (step.type) {
      case "filter": {
        const tr: TimeRange | null = timeRange ? null : filterToTimeRange(step.conditions, step.logic);
        if (tr) {
          timeRange = tr;
          break;
        }
        filterCount++;
        if (filterCount > 1) {
          // Two filters only merge cleanly when both are AND.
          if (step.logic !== "and" || query.where.logic !== "and") return null;
          query.where.conditions.push(...step.conditions);
        } else {
          query.where = { conditions: [...step.conditions], logic: step.logic };
        }
        break;
      }
      case "group_by":
        query.groupBy = [...step.groupFields];
        query.aggregations = [...step.aggregations];
        break;
      case "aggregate":
        query.aggregations = [...step.aggregations];
        break;
      case "having":
        query.having = { conditions: [...step.conditions], logic: step.logic };
        break;
      case "sort":
        query.orderBy = [...step.sorts];
        break;
      case "select_fields":
        query.selectFields = [...step.fields];
        break;
      case "limit":
        if (step.offset) return null;
        query.limit = step.count;
        break;
      default:
        return null;
    }
  }
  return { query, timeRange };
}

const MACRO_PRESETS: Record<string, string> = {
  "{{now-1h}}": "1h",
  "{{now-6h}}": "6h",
  "{{now-24h}}": "24h",
  "{{now-7d}}": "7d",
  "{{now-30d}}": "30d",
  "{{now-90d}}": "90d",
};

function filterToTimeRange(conditions: FilterCondition[], logic: "and" | "or"): TimeRange | null {
  if (logic !== "and" || conditions.length !== 2) return null;
  const [a, b] = conditions;
  if (!a || !b || a.field !== b.field || a.operator !== "gte" || b.operator !== "lte") return null;
  if (b.value !== "{{now}}") return null;
  const preset = typeof a.value === "string" ? MACRO_PRESETS[a.value] : undefined;
  return preset ? { preset } : null;
}

// ─── Parsing helpers ───────────────────────────────────

function stripIdent(s: string): string {
  const bare = s.replace(/^\[|\]$/g, "").replace(/^`|`$/g, "").trim();
  // "alias.field" (inserted by the schema sidebar) → "field"; the visual
  // builder works on the combined field list of all sources.
  const dot = bare.lastIndexOf(".");
  return dot >= 0 ? bare.slice(dot + 1) : bare;
}

/** Replace quoted string contents so keyword checks don't match inside them. */
function stripStrings(s: string): string {
  return s.replace(/'(?:[^']|'')*'/g, "''");
}

/** Split by commas that aren't inside parentheses or quotes */
function splitTopLevel(s: string): string[] {
  const result: string[] = [];
  let depth = 0;
  let inStr = false;
  let current = "";
  for (const ch of s) {
    if (ch === "'" && !inStr) { inStr = true; current += ch; continue; }
    if (ch === "'" && inStr) { inStr = false; current += ch; continue; }
    if (inStr) { current += ch; continue; }
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      result.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) result.push(current);
  return result;
}

/** Parse a WHERE/HAVING clause string into conditions + logic. Throws when
 *  the clause mixes AND/OR, uses parentheses, or has a condition the builder
 *  can't express. */
function parseWhereClause(s: string): { conditions: FilterCondition[]; logic: "and" | "or" } {
  const bare = stripStrings(s);
  if (/[()]/.test(bare)) throw new Unrepresentable();
  const hasOr = /\bOR\b/i.test(bare);
  const hasAnd = /\bAND\b/i.test(bare);
  if (hasOr && hasAnd) throw new Unrepresentable();
  const logic: "and" | "or" = hasOr ? "or" : "and";
  const splitter = logic === "or" ? /\s+OR\s+/i : /\s+AND\s+/i;

  const conditions: FilterCondition[] = [];
  for (const part of s.split(splitter)) {
    const c = parseCondition(part.trim());
    if (!c) throw new Unrepresentable();
    conditions.push(c);
  }
  return { conditions, logic };
}

function parseCondition(s: string): FilterCondition | null {
  const F = `(${IDENT})`;
  // IS NULL / IS NOT NULL
  let m = s.match(new RegExp(`^${F}\\s+IS\\s+NOT\\s+NULL$`, "i"));
  if (m) return { field: stripIdent(m[1]!), operator: "is_not_null" };
  m = s.match(new RegExp(`^${F}\\s+IS\\s+NULL$`, "i"));
  if (m) return { field: stripIdent(m[1]!), operator: "is_null" };

  // LIKE patterns
  m = s.match(new RegExp(`^${F}\\s+NOT\\s+LIKE\\s+'%(.+)%'$`, "i"));
  if (m) return { field: stripIdent(m[1]!), operator: "not_contains", value: m[2]!.replace(/''/g, "'") };
  m = s.match(new RegExp(`^${F}\\s+LIKE\\s+'%(.+)%'$`, "i"));
  if (m) return { field: stripIdent(m[1]!), operator: "contains", value: m[2]!.replace(/''/g, "'") };
  m = s.match(new RegExp(`^${F}\\s+LIKE\\s+'(.+)%'$`, "i"));
  if (m) return { field: stripIdent(m[1]!), operator: "starts_with", value: m[2]!.replace(/''/g, "'") };
  m = s.match(new RegExp(`^${F}\\s+LIKE\\s+'%(.+)'$`, "i"));
  if (m) return { field: stripIdent(m[1]!), operator: "ends_with", value: m[2]!.replace(/''/g, "'") };

  // Comparison operators: >=, <=, !=, <>, >, <, =
  m = s.match(new RegExp(`^${F}\\s*(>=|<=|!=|<>|>|<|=)\\s*(.+)$`));
  if (m) {
    const opMap: Record<string, FilterCondition["operator"]> = {
      "=": "eq", "!=": "neq", "<>": "neq", ">": "gt", ">=": "gte", "<": "lt", "<=": "lte",
    };
    const value = parseSqlLiteral(m[3]!.trim());
    if (value === undefined) return null;
    return {
      field: stripIdent(m[1]!),
      operator: opMap[m[2]!] ?? "eq",
      value,
    };
  }

  return null;
}

/** Literal → value, or undefined when it isn't a literal (e.g. a column
 *  reference, which the builder can't compare against). */
function parseSqlLiteral(s: string): string | number | boolean | null | undefined {
  if (/^NULL$/i.test(s)) return null;
  if (/^TRUE$/i.test(s)) return true;
  if (/^FALSE$/i.test(s)) return false;
  // Quoted string
  if (/^'(?:[^']|'')*'$/.test(s)) {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  // Number
  const n = Number(s);
  if (s !== "" && !isNaN(n)) return n;
  return undefined;
}
