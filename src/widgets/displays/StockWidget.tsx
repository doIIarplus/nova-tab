import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  LineChart, Line, ResponsiveContainer, YAxis, ReferenceLine, Tooltip,
} from "recharts";
import type { WidgetRenderProps } from "@/core/types/widget.js";
import type { DataTable } from "@/core/types/common.js";
import { TrendingUp, TrendingDown, Minus, KeyRound, CandlestickChart } from "lucide-react";
import { cn } from "@/lib/cn.js";
import { useChartColors } from "./useChartColors.js";
import { EmptyState } from "./EmptyState.js";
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

  return Array.from(bySymbol.entries()).map(([symbol, rows]) => ({
    symbol,
    rows: rows.sort((a, b) => a.date.localeCompare(b.date)),
  }));
}

/* ── Alpha Vantage self-fetch (fallback mode) ── */

async function fetchSymbolAV(
  apiKey: string,
  symbol: string,
  fn: string,
  outputsize: string,
): Promise<StockData> {
  const url = `https://www.alphavantage.co/query?function=${fn}&symbol=${encodeURIComponent(symbol)}&outputsize=${outputsize}&apikey=${apiKey}`;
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
    .sort((a, b) => a.date.localeCompare(b.date));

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
  for (let i = 0; i < symbols.length; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 1200));
    try {
      const data = await fetchSymbolAV(apiKey, symbols[i]!, fn, outputsize);
      results.push(data);
    } catch {
      // Skip failed symbols silently — they'll show as missing in the UI
    }
  }
  return results;
}

/* ── Tooltip ── */

function ChartTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload?: { close: number; date: string } }> }) {
  if (!active || !payload?.length) return null;
  const p = payload[0]?.payload;
  if (!p) return null;
  return (
    <div className="bg-surface-900/95 border border-surface-700/50 rounded-lg px-2.5 py-1.5 text-xs shadow-xl">
      <div className="text-surface-100 font-medium tabular-nums">${p.close.toFixed(2)}</div>
      <div className="text-surface-500 text-xs">{p.date}</div>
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
  const change = price - prevClose;
  const changePct = prevClose !== 0 ? (change / prevClose) * 100 : 0;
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
      <div className="flex items-start justify-between">
        <div>
          <div className="text-xs text-surface-400 font-medium uppercase">
            {data.symbol}
          </div>
          <div className="text-2xl font-light tabular-nums">${price.toFixed(2)}</div>
        </div>
        <div
          className={cn(
            "flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium tabular-nums",
            isUp && "bg-emerald-500/15 text-emerald-600",
            isDown && "bg-red-500/15 text-red-600",
            !isUp && !isDown && "bg-surface-800 text-surface-400",
          )}
        >
          {isUp ? <TrendingUp size={12} /> : isDown ? <TrendingDown size={12} /> : <Minus size={12} />}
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
              stroke="currentColor"
              strokeDasharray="3 3"
              className="text-surface-700"
            />
            <Tooltip
              content={<ChartTooltip />}
              cursor={{ stroke: "currentColor", strokeWidth: 1, className: "text-surface-600" }}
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
      <div className="flex items-center gap-3 text-xs text-surface-500 tabular-nums">
        {high != null && <span>H: ${high.toFixed(2)}</span>}
        {low != null && <span>L: ${low.toFixed(2)}</span>}
        {vol != null && (
          <span>
            Vol:{" "}
            {vol >= 1_000_000
              ? `${(vol / 1_000_000).toFixed(1)}M`
              : vol >= 1_000
                ? `${(vol / 1_000).toFixed(1)}K`
                : vol.toLocaleString()}
          </span>
        )}
        <span className="text-surface-600 ml-auto">{latest.date}</span>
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

  const { data: apiKey } = useQuery({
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

  const isLoading = pipelineStocks ? dataStatus === "loading" : avLoading;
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
      <div className="h-full flex items-center justify-center text-surface-500 text-sm">
        Loading…
      </div>
    );
  }

  if (hasError && allStocks.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-red-400 text-sm text-center px-4">
        {firstError instanceof Error ? firstError.message : "Failed to load stock data"}
      </div>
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
            let changeClass = "";
            if (d && d.rows.length >= 2) {
              const ch =
                d.rows[d.rows.length - 1]!.close - d.rows[d.rows.length - 2]!.close;
              changeClass = ch > 0 ? "text-emerald-600" : ch < 0 ? "text-red-600" : "";
            }
            return (
              <button
                key={sym}
                onClick={() => setActiveSymbol(sym)}
                className={cn(
                  "px-2 py-0.5 rounded-md text-xs font-semibold uppercase transition-colors cursor-pointer shrink-0",
                  isActive
                    ? "bg-surface-700/60 text-surface-100"
                    : "text-surface-500 hover:text-surface-300",
                  isMissing && "opacity-50",
                )}
              >
                {sym}
                {isMissing && <span className="ml-1 text-red-500">!</span>}
                {d && d.rows.length >= 2 && (
                  <span className={cn("ml-1 font-medium", changeClass)}>
                    {(
                      ((d.rows[d.rows.length - 1]!.close - d.rows[d.rows.length - 2]!.close) /
                        d.rows[d.rows.length - 2]!.close) *
                      100
                    ).toFixed(1)}
                    %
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
        <div className="flex-1 flex items-center justify-center text-surface-500 text-xs text-center px-4">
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
