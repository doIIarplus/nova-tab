import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  LineChart, Line, ResponsiveContainer, YAxis, ReferenceLine, Tooltip,
} from "recharts";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import type { DataTable } from "@/core/types/common.js";
import { TrendingUp, TrendingDown, Minus, KeyRound, CandlestickChart, Loader2, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { useChartColors } from "./useChartColors.js";
import { EmptyState } from "./EmptyState.js";
import { formatCompactNumber, formatDateTime, isDateOnlyString, parseDateValue } from "./display-format.js";
import { getCredential } from "@/core/auth/token-cache.js";
import { useConnectorStore } from "@/stores/connector-store.js";

/* ── Types ── */

interface StockRow {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  symbol?: string;
}

interface StockData {
  symbol: string;
  rows: StockRow[];
}

/* ── Helpers ── */

function parseSymbols(raw?: unknown): string[] {
  if (!raw || typeof raw !== "string") return [];
  return raw
    .split(/[,\s]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
}

const priceFmt = new Intl.NumberFormat(undefined, {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
/** "$1,234.56" — thousands separators (§11); "—" for missing. */
function fmtPrice(v: number | null | undefined): string {
  return v != null && Number.isFinite(v) ? priceFmt.format(v) : "—";
}

function fmtStockDate(raw: string): string {
  const d = parseDateValue(raw);
  return d ? formatDateTime(d, !isDateOnlyString(raw)) : raw;
}

/** Day-over-day change; null when there's no usable previous close. */
function dayChange(rows: StockRow[]): { change: number; pct: number } | null {
  if (rows.length < 2) return null;
  const last = rows[rows.length - 1]!.close;
  const prev = rows[rows.length - 2]!.close;
  if (!Number.isFinite(last) || !Number.isFinite(prev) || prev === 0) return null;
  return { change: last - prev, pct: ((last - prev) / prev) * 100 };
}

/** Detect whether a DataTable has the fields we need */
function hasStockFields(data: DataTable | null): boolean {
  if (!data || data.rows.length === 0) return false;
  const row = data.rows[0]!;
  return "close" in row && "date" in row;
}

/** Convert pipeline DataTable rows into StockData grouped by symbol */
function dataTableToStockData(data: DataTable): StockData[] {
  const bySymbol = new Map<string, StockRow[]>();

  for (const row of data.rows) {
    const symbol = String(row.symbol ?? row.ticker ?? "STOCK").toUpperCase();
    const entry: StockRow = {
      date: String(row.date ?? ""),
      open: Number(row.open ?? 0) || 0,
      high: Number(row.high ?? 0) || 0,
      low: Number(row.low ?? 0) || 0,
      close: Number(row.close ?? 0) || 0,
      volume: Number(row.volume ?? 0) || 0,
      symbol,
    };
    if (!bySymbol.has(symbol)) bySymbol.set(symbol, []);
    bySymbol.get(symbol)!.push(entry);
  }

  return Array.from(bySymbol.entries())
    .map(([symbol, rows]) => ({
      symbol,
      // Rows without a usable close would plot as a fake $0 crash.
      rows: rows.filter((r) => r.close > 0).sort((a, b) => a.date.localeCompare(b.date)),
    }))
    .filter((s) => s.rows.length > 0);
}

/* ── Alpha Vantage self-fetch (fallback mode) ── */

async function fetchSymbolAV(
  apiKey: string,
  symbol: string,
  fn: string,
  outputsize: string,
): Promise<StockData> {
  const url = `https://www.alphavantage.co/query?function=${encodeURIComponent(fn)}&symbol=${encodeURIComponent(symbol)}&outputsize=${encodeURIComponent(outputsize)}&apikey=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (json["Error Message"]) throw new Error(json["Error Message"]);
  if (json["Note"] || json["Information"])
    throw new Error("Rate limited — will retry shortly");

  const tsKey = Object.keys(json).find((k) => k.includes("Time Series"));
  if (!tsKey) throw new Error(`No data for ${symbol}`);

  const ts = json[tsKey] as Record<string, Record<string, string>>;
  const rows = Object.entries(ts)
    .map(([date, v]) => ({
      date,
      open: parseFloat(v["1. open"] ?? "0") || 0,
      high: parseFloat(v["2. high"] ?? "0") || 0,
      low: parseFloat(v["3. low"] ?? "0") || 0,
      close: parseFloat(v["4. close"] ?? "0") || 0,
      volume: parseInt(v["5. volume"] ?? "0", 10) || 0,
    }))
    .filter((r) => r.close > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (rows.length === 0) throw new Error(`No data for ${symbol}`);

  return { symbol, rows };
}

/** Fetch all symbols sequentially with a delay between each to respect AV rate limits */
async function fetchAllSymbolsAV(
  apiKey: string,
  symbols: string[],
  fn: string,
  outputsize: string,
): Promise<StockData[]> {
  const results: StockData[] = [];
  let firstError: unknown = null;
  for (let i = 0; i < symbols.length; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 1200));
    try {
      const data = await fetchSymbolAV(apiKey, symbols[i]!, fn, outputsize);
      results.push(data);
    } catch (e) {
      // Individual failures show as missing tabs in the UI…
      firstError ??= e;
    }
  }
  // …but if *every* symbol failed, surface the reason (rate limit, bad key)
  // instead of a generic "no data".
  if (results.length === 0 && firstError) throw firstError;
  return results;
}

/* ── Tooltip ── */

/** Price-specific tooltip (price + date), styled to match the shared ChartTooltip. */
function PriceTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload?: { close: number; date: string } }> }) {
  if (!active || !payload?.length) return null;
  const p = payload[0]?.payload;
  if (!p) return null;
  return (
    <div className="bg-surface-850 border border-surface-700 rounded-lg px-2.5 py-1.5 text-xs shadow-md shadow-black/30">
      <div className="text-surface-100 font-medium tabular-nums">{fmtPrice(p.close)}</div>
      <div className="text-surface-400 tabular-nums">{fmtStockDate(p.date)}</div>
    </div>
  );
}

/* ── Sub-components ── */

function StockDetail({ data }: { data: StockData }) {
  const chart = useChartColors();
  const rows = data.rows;
  const latest = rows[rows.length - 1]!;
  const previous = rows.length > 1 ? rows[rows.length - 2]! : null;
  const price = latest.close;
  const prevClose = previous ? previous.close : price;
  const delta = dayChange(rows);
  const change = delta?.change ?? 0;
  const changePct = delta?.pct ?? 0;
  const isUp = change > 0;
  const isDown = change < 0;

  const sparkData = useMemo(() => {
    return rows.slice(-60).map((r) => ({ close: r.close, date: r.date }));
  }, [rows]);

  const domain = useMemo(() => {
    const vals = sparkData.map((d) => d.close);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const pad = (max - min) * 0.1 || 1;
    return [min - pad, max + pad] as [number, number];
  }, [sparkData]);

  const high = latest.high;
  const low = latest.low;
  const vol = latest.volume;

  return (
    <>
      {/* Header */}
      <div className="flex items-start justify-between gap-2 min-w-0">
        <div className="min-w-0">
          <div className="text-xs text-surface-300 font-medium">
            {data.symbol}
          </div>
          <div className="text-2xl font-light tracking-tight tabular-nums text-surface-50 truncate">
            {fmtPrice(price)}
          </div>
        </div>
        <div
          className={cn(
            "flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium tabular-nums shrink-0",
            isUp && "bg-success-muted text-success-default",
            isDown && "bg-danger-muted text-danger-default",
            !isUp && !isDown && "bg-surface-800 text-surface-400",
          )}
          aria-label={`${isUp ? "Up" : isDown ? "Down" : "Unchanged"} ${Math.abs(change).toFixed(2)} (${Math.abs(changePct).toFixed(2)}%) since previous close`}
        >
          {isUp ? <TrendingUp size={12} aria-hidden /> : isDown ? <TrendingDown size={12} aria-hidden /> : <Minus size={12} aria-hidden />}
          {change >= 0 ? "+" : ""}
          {change.toFixed(2)} ({changePct >= 0 ? "+" : ""}
          {changePct.toFixed(2)}%)
        </div>
      </div>

      {/* Sparkline chart */}
      <div className="flex-1 min-h-0 -mx-1">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={sparkData} margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
            <YAxis domain={domain} hide />
            <ReferenceLine
              y={prevClose}
              stroke={chart.axisLine.stroke}
              strokeDasharray="3 3"
            />
            <Tooltip
              content={<PriceTooltip />}
              cursor={{ stroke: chart.axisLine.stroke, strokeWidth: 1 }}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="close"
              stroke={isUp ? chart.positive : isDown ? chart.negative : chart.tick.fill}
              strokeWidth={1.5}
              dot={false}
              activeDot={{ r: 3, strokeWidth: 0, fill: isUp ? chart.positive : isDown ? chart.negative : chart.tick.fill }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Footer stats */}
      <div className="flex items-center gap-x-3 gap-y-0.5 flex-wrap text-xs text-surface-400 tabular-nums">
        {high > 0 && <span><span className="text-surface-500">H</span> {fmtPrice(high)}</span>}
        {low > 0 && <span><span className="text-surface-500">L</span> {fmtPrice(low)}</span>}
        {vol > 0 && (
          <span><span className="text-surface-500">Vol</span> {formatCompactNumber(vol)}</span>
        )}
        <span className="text-surface-500 ml-auto">{fmtStockDate(latest.date)}</span>
      </div>
    </>
  );
}

/* ── Main widget (hybrid: data-driven + AV self-fetch fallback) ── */

export function StockWidget({ config, data, options, dataStatus }: WidgetRenderProps) {
  // ── Mode 1: Pipeline data (any connector/derived/manual source) ──
  const pipelineStocks = useMemo(() => {
    if (hasStockFields(data)) return dataTableToStockData(data!);
    return null;
  }, [data]);

  // ── Mode 2: Alpha Vantage self-fetch fallback ──
  // If pipeline provided data, skip AV entirely
  const avSymbols = pipelineStocks ? [] : parseSymbols(options.symbols);

  // For AV mode, grab the API key from the first linked data source connector
  const firstConnectorId = !pipelineStocks ? config.dataSources[0]?.connectorInstanceId : undefined;
  const connectorInstance = useConnectorStore((s) =>
    firstConnectorId ? s.getInstance(firstConnectorId) : undefined,
  );

  const { data: apiKey, isLoading: keyLoading } = useQuery({
    queryKey: ["stock-api-key", firstConnectorId],
    queryFn: async () => {
      if (!firstConnectorId) return null;
      const cred = await getCredential(firstConnectorId);
      return cred?.apiKey ?? null;
    },
    staleTime: Infinity,
    enabled: !!firstConnectorId && avSymbols.length > 0,
  });

  const fn = (connectorInstance?.options?.function as string) ?? "TIME_SERIES_DAILY";
  const outputsize = (connectorInstance?.options?.outputsize as string) ?? "compact";

  // Single sequential fetch for all AV symbols
  const avSymbolsKey = avSymbols.join(",");
  const { data: avStocks, isLoading: avLoading, isError: avError, error: avErrorObj } = useQuery({
    queryKey: ["stock-batch", avSymbolsKey, fn, outputsize, apiKey],
    queryFn: () => fetchAllSymbolsAV(apiKey!, avSymbols, fn, outputsize),
    enabled: !!apiKey && avSymbols.length > 0,
    staleTime: 5 * 60_000,
    refetchInterval: 15 * 60_000,
  });

  // ── Unify both modes ──
  const allStocks: StockData[] = pipelineStocks ?? avStocks ?? [];
  const loadedSymbols = new Set(allStocks.map((s) => s.symbol));
  const allSymbols = pipelineStocks
    ? allStocks.map((s) => s.symbol)
    : avSymbols.length > 0 ? avSymbols : allStocks.map((s) => s.symbol);

  const [activeSymbol, setActiveSymbol] = useState(allSymbols[0] ?? "");
  useEffect(() => {
    if (allSymbols.length > 0 && !allSymbols.includes(activeSymbol)) {
      setActiveSymbol(allSymbols[0]!);
    }
  }, [allSymbols.join(",")]);

  // Include the key lookup, or "API key not found" flashes while it resolves.
  const isLoading = pipelineStocks ? dataStatus === "loading" : avLoading || keyLoading;
  const hasError = !pipelineStocks && avError;
  const firstError = avErrorObj;

  // ── Empty states ──
  if (!pipelineStocks && avSymbols.length === 0) {
    return (
      <EmptyState
        icon={CandlestickChart}
        title="No stock data"
        hint="Connect a data source with stock fields (date, close, etc.) or add ticker symbols in widget settings for Alpha Vantage"
      />
    );
  }

  if (!pipelineStocks && avSymbols.length > 0 && !apiKey && !isLoading) {
    return (
      <EmptyState
        icon={KeyRound}
        title="API key not found"
        hint="Link an Alpha Vantage connector for self-fetch mode"
      />
    );
  }

  if (isLoading && allStocks.length === 0) {
    return (
      <div className="h-full flex items-center justify-center gap-2 text-surface-400 text-sm" role="status">
        <Loader2 size={16} className="animate-spin" aria-hidden />
        Loading quotes…
      </div>
    );
  }

  if (hasError && allStocks.length === 0) {
    return (
      <EmptyState
        icon={AlertTriangle}
        tone="danger"
        title="Couldn't load quotes"
        hint={firstError instanceof Error ? firstError.message : "Check your Alpha Vantage key and try again"}
      />
    );
  }

  if (allStocks.length === 0) {
    return (
      <EmptyState
        icon={CandlestickChart}
        title="No stock data available"
        hint="Link a data source or add ticker symbols in widget settings"
      />
    );
  }

  const active = allStocks.find((s) => s.symbol === activeSymbol);

  return (
    <div className="h-full flex flex-col gap-1.5 text-surface-200 overflow-hidden">
      {/* Symbol tabs (multiple tickers) */}
      {allSymbols.length > 1 && (
        <div className="flex gap-1 overflow-x-auto shrink-0 cal-no-scrollbar -mx-0.5 px-0.5">
          {allSymbols.map((sym) => {
            const d = allStocks.find((s) => s.symbol === sym);
            const isActive = sym === activeSymbol;
            const isMissing = !avLoading && !loadedSymbols.has(sym);
            const delta = d ? dayChange(d.rows) : null;
            const changeClass = !delta
              ? ""
              : delta.change > 0
                ? "text-success-default"
                : delta.change < 0
                  ? "text-danger-default"
                  : "";
            return (
              <button
                key={sym}
                type="button"
                onClick={() => setActiveSymbol(sym)}
                aria-pressed={isActive}
                title={isMissing ? `No data for ${sym}` : undefined}
                className={cn(
                  "inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold transition-colors duration-150 cursor-pointer shrink-0 tabular-nums",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40",
                  isActive
                    ? "bg-surface-700/60 text-surface-100"
                    : "text-surface-400 hover:text-surface-200",
                  isMissing && "opacity-60",
                )}
              >
                {sym}
                {isMissing && <AlertTriangle size={12} className="ml-1 text-danger-default" aria-label="no data" />}
                {delta && (
                  <span className={cn("ml-1 font-medium", changeClass)}>
                    {delta.pct > 0 ? "+" : ""}
                    {delta.pct.toFixed(1)}%
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Active stock detail */}
      {active ? (
        <StockDetail data={active} />
      ) : (
        <div className="flex-1 flex items-center justify-center text-surface-400 text-sm text-center px-4">
          {avLoading
            ? "Loading…"
            : !loadedSymbols.has(activeSymbol)
              ? `No data for ${activeSymbol}`
              : "No data"}
        </div>
      )}
    </div>
  );
}
