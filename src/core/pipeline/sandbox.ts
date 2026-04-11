/**
 * Safe expression evaluator for computed fields and custom expressions.
 *
 * Uses a recursive-descent parser that only evaluates a safe subset of
 * JavaScript expressions. No eval() or new Function() — the parser and
 * evaluator are fully self-contained, so user-provided expressions cannot
 * escape the sandbox or access prototypes/constructors.
 */
import type { NormalizedRecord } from "@/core/types/common.js";

// ─── Token types ────────────────────────────────────────

type TokenType =
  | "number" | "string" | "ident" | "op" | "dot" | "open_paren" | "close_paren"
  | "open_bracket" | "close_bracket" | "comma" | "question" | "colon" | "eof";

interface Token {
  type: TokenType;
  value: string;
  start: number;
}

// ─── Tokenizer ──────────────────────────────────────────

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    // Skip whitespace
    if (/\s/.test(expr[i]!)) { i++; continue; }

    const start = i;
    const ch = expr[i]!;

    // Number literal
    if (/\d/.test(ch) || (ch === "." && i + 1 < expr.length && /\d/.test(expr[i + 1]!))) {
      while (i < expr.length && /[\d.]/.test(expr[i]!)) i++;
      // Support scientific notation
      if (i < expr.length && (expr[i] === "e" || expr[i] === "E")) {
        i++;
        if (i < expr.length && (expr[i] === "+" || expr[i] === "-")) i++;
        while (i < expr.length && /\d/.test(expr[i]!)) i++;
      }
      tokens.push({ type: "number", value: expr.slice(start, i), start });
      continue;
    }

    // String literal
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      i++;
      let str = "";
      while (i < expr.length && expr[i] !== quote) {
        if (expr[i] === "\\") { i++; str += expr[i] ?? ""; }
        else { str += expr[i]; }
        i++;
      }
      i++; // closing quote
      tokens.push({ type: "string", value: str, start });
      continue;
    }

    // Identifier or keyword
    if (/[a-zA-Z_$]/.test(ch)) {
      while (i < expr.length && /[\w$]/.test(expr[i]!)) i++;
      tokens.push({ type: "ident", value: expr.slice(start, i), start });
      continue;
    }

    // Multi-character operators
    const two = expr.slice(i, i + 2);
    const three = expr.slice(i, i + 3);
    if (three === "===" || three === "!==") {
      tokens.push({ type: "op", value: three, start }); i += 3; continue;
    }
    if (two === "==" || two === "!=" || two === "<=" || two === ">=" || two === "&&" || two === "||" || two === "**") {
      tokens.push({ type: "op", value: two, start }); i += 2; continue;
    }

    // Single-character tokens
    if ("+-*/%<>!".includes(ch)) { tokens.push({ type: "op", value: ch, start }); i++; continue; }
    if (ch === ".") { tokens.push({ type: "dot", value: ".", start }); i++; continue; }
    if (ch === "(") { tokens.push({ type: "open_paren", value: "(", start }); i++; continue; }
    if (ch === ")") { tokens.push({ type: "close_paren", value: ")", start }); i++; continue; }
    if (ch === "[") { tokens.push({ type: "open_bracket", value: "[", start }); i++; continue; }
    if (ch === "]") { tokens.push({ type: "close_bracket", value: "]", start }); i++; continue; }
    if (ch === ",") { tokens.push({ type: "comma", value: ",", start }); i++; continue; }
    if (ch === "?") { tokens.push({ type: "question", value: "?", start }); i++; continue; }
    if (ch === ":") { tokens.push({ type: "colon", value: ":", start }); i++; continue; }

    throw new Error(`Unexpected character: '${ch}' at position ${i}`);
  }

  tokens.push({ type: "eof", value: "", start: i });
  return tokens;
}

// ─── Parser + Evaluator ─────────────────────────────────

const ALLOWED_MATH: Record<string, (...args: number[]) => number> = {
  abs: Math.abs, ceil: Math.ceil, floor: Math.floor, round: Math.round,
  max: Math.max, min: Math.min, pow: Math.pow, sqrt: Math.sqrt,
  log: Math.log, log2: Math.log2, log10: Math.log10,
  sign: Math.sign, trunc: Math.trunc, random: Math.random,
  PI: () => Math.PI, E: () => Math.E,
};

const ALLOWED_STRING_METHODS = new Set([
  "toUpperCase", "toLowerCase", "trim", "trimStart", "trimEnd",
  "startsWith", "endsWith", "includes", "indexOf", "lastIndexOf",
  "slice", "substring", "replace", "replaceAll", "split", "charAt",
  "padStart", "padEnd", "repeat",
]);

const ALLOWED_ARRAY_METHODS = new Set([
  "includes", "indexOf", "lastIndexOf", "join", "slice",
  "map", "filter", "find", "some", "every", "reduce",
  "flat", "flatMap", "concat", "reverse", "sort",
]);

class ExprParser {
  private tokens: Token[];
  private pos = 0;
  private scope: Record<string, unknown>;

  constructor(tokens: Token[], scope: Record<string, unknown>) {
    this.tokens = tokens;
    this.scope = scope;
  }

  private peek(): Token { return this.tokens[this.pos]!; }
  private advance(): Token { return this.tokens[this.pos++]!; }

  private expect(type: TokenType, value?: string): Token {
    const t = this.advance();
    if (t.type !== type || (value !== undefined && t.value !== value)) {
      throw new Error(`Expected ${type}${value ? ` '${value}'` : ""}, got ${t.type} '${t.value}'`);
    }
    return t;
  }

  parse(): unknown {
    const result = this.parseExpression();
    if (this.peek().type !== "eof") {
      throw new Error(`Unexpected token: '${this.peek().value}'`);
    }
    return result;
  }

  // expression = ternary
  private parseExpression(): unknown {
    return this.parseTernary();
  }

  // ternary = logicOr ('?' expression ':' expression)?
  private parseTernary(): unknown {
    let result = this.parseLogicOr();
    if (this.peek().type === "question") {
      this.advance();
      const consequent = this.parseExpression();
      this.expect("colon");
      const alternate = this.parseExpression();
      result = result ? consequent : alternate;
    }
    return result;
  }

  // logicOr = logicAnd ('||' logicAnd)*
  private parseLogicOr(): unknown {
    let left = this.parseLogicAnd();
    while (this.peek().value === "||") {
      this.advance();
      const right = this.parseLogicAnd();
      left = left || right;
    }
    return left;
  }

  // logicAnd = equality ('&&' equality)*
  private parseLogicAnd(): unknown {
    let left = this.parseEquality();
    while (this.peek().value === "&&") {
      this.advance();
      const right = this.parseEquality();
      left = left && right;
    }
    return left;
  }

  // equality = comparison (('=='|'!='|'==='|'!==') comparison)*
  private parseEquality(): unknown {
    let left = this.parseComparison();
    while (this.peek().value === "==" || this.peek().value === "!=" ||
           this.peek().value === "===" || this.peek().value === "!==") {
      const op = this.advance().value;
      const right = this.parseComparison();
      if (op === "==") left = left == right;
      else if (op === "!=") left = left != right;
      else if (op === "===") left = left === right;
      else if (op === "!==") left = left !== right;
    }
    return left;
  }

  // comparison = addition (('<'|'>'|'<='|'>=') addition)*
  private parseComparison(): unknown {
    let left = this.parseAddition();
    while (this.peek().value === "<" || this.peek().value === ">" ||
           this.peek().value === "<=" || this.peek().value === ">=") {
      const op = this.advance().value;
      const right = this.parseAddition();
      const l = left as number, r = right as number;
      if (op === "<") left = l < r;
      else if (op === ">") left = l > r;
      else if (op === "<=") left = l <= r;
      else if (op === ">=") left = l >= r;
    }
    return left;
  }

  // addition = multiplication (('+'|'-') multiplication)*
  private parseAddition(): unknown {
    let left = this.parseMultiplication();
    while (this.peek().value === "+" || this.peek().value === "-") {
      const op = this.advance().value;
      const right = this.parseMultiplication();
      if (op === "+") left = (left as number) + (right as number);
      else left = (left as number) - (right as number);
    }
    return left;
  }

  // multiplication = exponent (('*'|'/'|'%') exponent)*
  private parseMultiplication(): unknown {
    let left = this.parseExponent();
    while (this.peek().value === "*" || this.peek().value === "/" || this.peek().value === "%") {
      const op = this.advance().value;
      const right = this.parseExponent();
      if (op === "*") left = (left as number) * (right as number);
      else if (op === "/") left = (left as number) / (right as number);
      else left = (left as number) % (right as number);
    }
    return left;
  }

  // exponent = unary ('**' unary)*
  private parseExponent(): unknown {
    let left = this.parseUnary();
    while (this.peek().value === "**") {
      this.advance();
      const right = this.parseUnary();
      left = (left as number) ** (right as number);
    }
    return left;
  }

  // unary = ('!'|'-'|'+'|'typeof') unary | postfix
  private parseUnary(): unknown {
    if (this.peek().value === "!") {
      this.advance(); return !this.parseUnary();
    }
    if (this.peek().value === "-") {
      this.advance(); return -(this.parseUnary() as number);
    }
    if (this.peek().value === "+") {
      this.advance(); return +(this.parseUnary() as number);
    }
    if (this.peek().type === "ident" && this.peek().value === "typeof") {
      this.advance(); return typeof this.parseUnary();
    }
    return this.parsePostfix();
  }

  // postfix = primary ('.' ident | '[' expression ']' | '(' args ')')*
  private parsePostfix(): unknown {
    let result = this.parsePrimary();

    while (true) {
      if (this.peek().type === "dot") {
        this.advance();
        const prop = this.expect("ident").value;
        result = this.accessProperty(result, prop);
      } else if (this.peek().type === "open_bracket") {
        this.advance();
        const index = this.parseExpression();
        this.expect("close_bracket");
        result = this.accessProperty(result, index);
      } else if (this.peek().type === "open_paren") {
        // Function call — result must be a callable from our safe scope
        this.advance();
        const args: unknown[] = [];
        if (this.peek().type !== "close_paren") {
          args.push(this.parseExpression());
          while (this.peek().type === "comma") {
            this.advance();
            args.push(this.parseExpression());
          }
        }
        this.expect("close_paren");
        if (typeof result === "function") {
          result = (result as Function)(...args);
        } else {
          throw new Error("Not a function");
        }
      } else {
        break;
      }
    }
    return result;
  }

  // primary = number | string | 'true' | 'false' | 'null' | 'undefined' | ident | '(' expression ')'
  private parsePrimary(): unknown {
    const t = this.peek();

    if (t.type === "number") {
      this.advance();
      return Number(t.value);
    }

    if (t.type === "string") {
      this.advance();
      return t.value;
    }

    if (t.type === "ident") {
      const name = t.value;
      if (name === "true") { this.advance(); return true; }
      if (name === "false") { this.advance(); return false; }
      if (name === "null") { this.advance(); return null; }
      if (name === "undefined") { this.advance(); return undefined; }
      if (name === "NaN") { this.advance(); return NaN; }
      if (name === "Infinity") { this.advance(); return Infinity; }

      if (!(name in this.scope)) {
        throw new Error(`Unknown variable: '${name}'`);
      }
      this.advance();
      return this.scope[name];
    }

    if (t.type === "open_paren") {
      this.advance();
      const result = this.parseExpression();
      this.expect("close_paren");
      return result;
    }

    throw new Error(`Unexpected token: '${t.value}'`);
  }

  private accessProperty(obj: unknown, prop: unknown): unknown {
    if (obj === null || obj === undefined) return undefined;

    const key = typeof prop === "number" ? prop : String(prop);

    // Block prototype chain access
    if (typeof key === "string" &&
        (key === "constructor" || key === "__proto__" || key === "prototype" ||
         key === "__defineGetter__" || key === "__defineSetter__" ||
         key === "__lookupGetter__" || key === "__lookupSetter__")) {
      return undefined;
    }

    // String property access
    if (typeof obj === "string") {
      if (key === "length") return obj.length;
      if (typeof key === "number") return obj[key];
      if (typeof key === "string" && ALLOWED_STRING_METHODS.has(key)) {
        return (obj as any)[key].bind(obj);
      }
      return undefined;
    }

    // Array property access
    if (Array.isArray(obj)) {
      if (key === "length") return obj.length;
      if (typeof key === "number") return obj[key];
      if (typeof key === "string" && ALLOWED_ARRAY_METHODS.has(key)) {
        return (obj as any)[key].bind(obj);
      }
      return undefined;
    }

    // Object property access (for row records, Math, etc.)
    if (typeof obj === "object") {
      const record = obj as Record<string, unknown>;
      if (Object.prototype.hasOwnProperty.call(record, key as string)) {
        const val = record[key as string];
        if (typeof val === "function") {
          // Only allow functions from our safe scope (Math methods, etc.)
          return val.bind(obj);
        }
        return val;
      }
      return undefined;
    }

    // Number property access
    if (typeof obj === "number") {
      if (key === "toFixed" || key === "toPrecision" || key === "toString") {
        return (obj as any)[key].bind(obj);
      }
      return undefined;
    }

    return undefined;
  }
}

// ─── Safe built-in scope ────────────────────────────────

function createSafeScope(
  row: NormalizedRecord,
  rows: NormalizedRecord[],
  index: number,
): Record<string, unknown> {
  const mathObj: Record<string, unknown> = {
    PI: Math.PI,
    E: Math.E,
    LN2: Math.LN2,
    LN10: Math.LN10,
    SQRT2: Math.SQRT2,
  };
  for (const [name, fn] of Object.entries(ALLOWED_MATH)) {
    mathObj[name] = fn;
  }

  return {
    row,
    rows,
    index,
    Math: mathObj,
    Number: (v: unknown) => Number(v),
    String: (v: unknown) => String(v),
    Boolean: (v: unknown) => Boolean(v),
    parseFloat: (v: string) => parseFloat(v),
    parseInt: (v: string, radix?: number) => parseInt(v, radix),
    isNaN: (v: unknown) => isNaN(v as number),
    isFinite: (v: unknown) => isFinite(v as number),
    Date: {
      now: () => Date.now(),
      parse: (s: string) => Date.parse(s),
    },
    JSON: {
      stringify: (v: unknown) => JSON.stringify(v),
    },
  };
}

// ─── Public API ─────────────────────────────────────────

export function evaluateExpression(
  expression: string,
  row: NormalizedRecord,
  rows: NormalizedRecord[],
  index: number,
): unknown {
  if (!expression || !expression.trim()) return null;

  try {
    const tokens = tokenize(expression);
    const scope = createSafeScope(row, rows, index);
    const parser = new ExprParser(tokens, scope);
    return parser.parse();
  } catch (e) {
    console.warn(`Expression evaluation failed: ${expression}`, e);
    return null;
  }
}
