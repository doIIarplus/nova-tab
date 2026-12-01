import { Download } from "lucide-react";
import type { DataTable } from "@/core/types/common.js";

const BTN =
  "flex items-center gap-1 px-2 h-7 rounded-lg text-xs text-surface-300 hover:text-surface-100 hover:bg-surface-800 transition-colors cursor-pointer " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40";

function csvCell(val: unknown): string {
  if (val === null || val === undefined) return "";
  const str = String(val);
  return /[",\r\n]/.test(str) || /^\s|\s$/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

export function ExportMenu({ data }: { data: DataTable | null }) {
  if (!data || data.rows.length === 0) return null;

  const exportCSV = () => {
    const fields = Object.keys(data.fields);
    const header = fields.map(csvCell).join(",");
    const rows = data.rows.map((row) => fields.map((f) => csvCell(row[f])).join(","));
    // CRLF per RFC 4180 — Excel on Windows mis-splits bare LF in quoted cells.
    const csv = [header, ...rows].join("\r\n");
    download(csv, `query-results-${stamp()}.csv`, "text/csv;charset=utf-8");
  };

  const exportJSON = () => {
    const json = JSON.stringify(data.rows, null, 2);
    download(json, `query-results-${stamp()}.json`, "application/json");
  };

  return (
    <div className="flex items-center gap-1" role="group" aria-label="Export results">
      <button onClick={exportCSV} className={BTN} title={`Download ${data.rows.length.toLocaleString()} rows as CSV`}>
        <Download size={14} />
        CSV
      </button>
      <button onClick={exportJSON} className={BTN} title={`Download ${data.rows.length.toLocaleString()} rows as JSON`}>
        <Download size={14} />
        JSON
      </button>
    </div>
  );
}

function download(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking synchronously can cancel the download before the browser has
  // read the blob; give it a tick.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
