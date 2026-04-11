import { Download } from "lucide-react";
import type { DataTable } from "@/core/types/common.js";

export function ExportMenu({ data }: { data: DataTable | null }) {
  if (!data || data.rows.length === 0) return null;

  const exportCSV = () => {
    const fields = Object.keys(data.fields);
    const header = fields.join(",");
    const rows = data.rows.map((row) =>
      fields
        .map((f) => {
          const val = row[f];
          if (val === null || val === undefined) return "";
          const str = String(val);
          return str.includes(",") || str.includes('"') || str.includes("\n")
            ? `"${str.replace(/"/g, '""')}"`
            : str;
        })
        .join(","),
    );
    const csv = [header, ...rows].join("\n");
    download(csv, "query-results.csv", "text/csv");
  };

  const exportJSON = () => {
    const json = JSON.stringify(data.rows, null, 2);
    download(json, "query-results.json", "application/json");
  };

  return (
    <div className="flex items-center gap-1">
      <button
        onClick={exportCSV}
        className="flex items-center gap-1 px-2 py-1 text-[10px] text-surface-400 hover:text-surface-200 transition-colors cursor-pointer"
      >
        <Download size={10} />
        CSV
      </button>
      <button
        onClick={exportJSON}
        className="flex items-center gap-1 px-2 py-1 text-[10px] text-surface-400 hover:text-surface-200 transition-colors cursor-pointer"
      >
        <Download size={10} />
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
  a.click();
  URL.revokeObjectURL(url);
}
