/**
 * Bidirectional sync between Visual Query and SQL.
 *
 * - visualQueryToSql: deterministic SQL generation from a VisualQuery
 * - validateSql: validation using node-sql-parser (CSP-safe, no eval)
 * - sqlToVisualQuery: best-effort regex parse of simple SELECT queries
 */

import type { FilterCondition, AggregationDef } from "@/core/types/transform.js";
import type { SelectedSource } from "./DatasetSelector.js";
import type { VisualQuery } from "./VisualQueryBuilder.js";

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

/**
 * Attempt to parse a SQL string back into a VisualQuery.
 * Returns null if the SQL is too complex or doesn't match the expected pattern.
 * Only parses the subset that the visual builder can represent.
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

  try {
    let rest = norm;

    // Extract LIMIT
    let limit = 1000;
    const limitMatch = rest.match(/\sLIMIT\s+(\d+)\s*$/i);
    if (limitMatch) {
      limit = parseInt(limitMatch[1]!, 10);
      rest = rest.slice(0, limitMatch.index!).trim();
    }

    // Extract ORDER BY
    const orderBy: { field: string; direction: "asc" | "desc" }[] = [];
    const orderMatch = rest.match(/\sORDER\s+BY\s+(.+)$/i);
    if (orderMatch) {
      rest = rest.slice(0, orderMatch.index!).trim();
      const orderParts = splitTopLevel(orderMatch[1]!);
      for (const part of orderParts) {
        const m = part.trim().match(/^(\[?[\w.]+\]?)\s*(ASC|DESC)?$/i);
        if (m) {
          orderBy.push({
            field: stripIdent(m[1]!),
            direction: (m[2]?.toLowerCase() as "asc" | "desc") ?? "asc",
          });
        }
      }
    }

    // Extract HAVING
    const having: { conditions: FilterCondition[]; logic: "and" | "or" } = { conditions: [], logic: "and" };
    const havingMatch = rest.match(/\sHAVING\s+(.+)$/i);
    if (havingMatch) {
      rest = rest.slice(0, havingMatch.index!).trim();
      const parsed = parseWhereClause(havingMatch[1]!);
      if (parsed) {
        having.conditions = parsed.conditions;
        having.logic = parsed.logic;
      }
    }

    // Extract GROUP BY
    const groupBy: string[] = [];
    const groupMatch = rest.match(/\sGROUP\s+BY\s+(.+)$/i);
    if (groupMatch) {
      rest = rest.slice(0, groupMatch.index!).trim();
      groupBy.push(...splitTopLevel(groupMatch[1]!).map((p) => stripIdent(p.trim())));
    }

    // Extract WHERE
    const where: { conditions: FilterCondition[]; logic: "and" | "or" } = { conditions: [], logic: "and" };
    const whereMatch = rest.match(/\sWHERE\s+(.+)$/i);
    if (whereMatch) {
      rest = rest.slice(0, whereMatch.index!).trim();
      const parsed = parseWhereClause(whereMatch[1]!);
      if (parsed) {
        where.conditions = parsed.conditions;
        where.logic = parsed.logic;
      }
    }

    // Extract FROM (skip it — we don't change source selection)
    rest = rest.replace(/\sFROM\s+.+$/i, "").trim();

    // Extract SELECT columns
    const selectPart = rest.replace(/^SELECT\s+/i, "").trim();
    const selectFields: string[] = [];
    const aggregations: AggregationDef[] = [];

    if (selectPart !== "*") {
      const cols = splitTopLevel(selectPart);
      for (const col of cols) {
        const trimCol = col.trim();
        // Check for aggregation: OP(field) AS alias
        const aggMatch = trimCol.match(
          /^(COUNT|COUNT_DISTINCT|SUM|AVG|MIN|MAX|MEDIAN|P50|P95|P99|FIRST|LAST)\((\[?[\w.]+\]?)\)\s+AS\s+(\[?[\w.]+\]?)$/i,
        );
        if (aggMatch) {
          const op = aggMatch[1]!.toLowerCase().replace(/ /g, "_") as AggregationDef["operation"];
          aggregations.push({
            sourceField: stripIdent(aggMatch[2]!),
            operation: op,
            outputField: stripIdent(aggMatch[3]!),
            outputLabel: stripIdent(aggMatch[3]!),
          });
        } else {
          // Plain column
          selectFields.push(stripIdent(trimCol));
        }
      }
    }

    // If we have groupBy + aggregations, don't put groupBy fields in selectFields
    const finalSelectFields = aggregations.length > 0
      ? []
      : selectFields.filter((f) => allFieldKeys.includes(f));

    return {
      selectFields: finalSelectFields,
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

// ─── Parsing helpers ───────────────────────────────────

function stripIdent(s: string): string {
  return s.replace(/^\[|\]$/g, "").replace(/^`|`$/g, "").trim();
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

/** Parse a WHERE/HAVING clause string into conditions + logic */
function parseWhereClause(s: string): { conditions: FilterCondition[]; logic: "and" | "or" } | null {
  // Determine logic: split by AND or OR (top-level only)
  const hasOr = /\bOR\b/i.test(s);
  const hasAnd = /\bAND\b/i.test(s);
  const logic: "and" | "or" = hasOr && !hasAnd ? "or" : "and";
  const splitter = logic === "or" ? /\s+OR\s+/i : /\s+AND\s+/i;
  const parts = s.split(splitter);

  const conditions: FilterCondition[] = [];
  for (const part of parts) {
    const c = parseCondition(part.trim());
    if (c) conditions.push(c);
  }
  return conditions.length > 0 ? { conditions, logic } : null;
}

function parseCondition(s: string): FilterCondition | null {
  // IS NULL / IS NOT NULL
  let m = s.match(/^(\[?[\w.]+\]?)\s+IS\s+NOT\s+NULL$/i);
  if (m) return { field: stripIdent(m[1]!), operator: "is_not_null" };
  m = s.match(/^(\[?[\w.]+\]?)\s+IS\s+NULL$/i);
  if (m) return { field: stripIdent(m[1]!), operator: "is_null" };

  // LIKE patterns
  m = s.match(/^(\[?[\w.]+\]?)\s+NOT\s+LIKE\s+'%(.+)%'$/i);
  if (m) return { field: stripIdent(m[1]!), operator: "not_contains", value: m[2]!.replace(/''/g, "'") };
  m = s.match(/^(\[?[\w.]+\]?)\s+LIKE\s+'%(.+)%'$/i);
  if (m) return { field: stripIdent(m[1]!), operator: "contains", value: m[2]!.replace(/''/g, "'") };
  m = s.match(/^(\[?[\w.]+\]?)\s+LIKE\s+'(.+)%'$/i);
  if (m) return { field: stripIdent(m[1]!), operator: "starts_with", value: m[2]!.replace(/''/g, "'") };
  m = s.match(/^(\[?[\w.]+\]?)\s+LIKE\s+'%(.+)'$/i);
  if (m) return { field: stripIdent(m[1]!), operator: "ends_with", value: m[2]!.replace(/''/g, "'") };

  // Comparison operators: >=, <=, !=, >, <, =
  m = s.match(/^(\[?[\w.]+\]?)\s*(>=|<=|!=|>|<|=)\s*(.+)$/);
  if (m) {
    const opMap: Record<string, FilterCondition["operator"]> = {
      "=": "eq", "!=": "neq", ">": "gt", ">=": "gte", "<": "lt", "<=": "lte",
    };
    return {
      field: stripIdent(m[1]!),
      operator: opMap[m[2]!] ?? "eq",
      value: parseSqlLiteral(m[3]!.trim()),
    };
  }

  return null;
}

function parseSqlLiteral(s: string): string | number | boolean | null {
  if (s === "NULL") return null;
  if (s === "TRUE") return true;
  if (s === "FALSE") return false;
  // Quoted string
  if (s.startsWith("'") && s.endsWith("'")) {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  // Number
  const n = Number(s);
  if (!isNaN(n) && s !== "") return n;
  return s;
}
